import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { NewEmployeeResourcesService } from "@open-base/core/company/workforce/domain/services/new-employee-resources.service"
import { z } from "zod"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"

const schema = z
  .object({
    commandId: z.string().regex(/^\S{1,200}$/),
    accountId: z.string().regex(/^\S{1,255}$/),
    employeeCode: z.string().trim().min(1).max(64),
    employeeName: z.string().trim().min(1).max(200),
    organizationName: z.string().trim().min(1).max(200),
    representativeName: z.string().trim().min(1).max(200),
    initialResponsibilities: z
      .array(z.enum(["MANAGER", "PEOPLE_OPERATIONS"]))
      .max(2)
      .refine((values) => new Set(values).size === values.length)
      .readonly(),
    effectiveOn: z.string().refine(CalendarDateValue.isValid),
    employmentType: z.enum(EmploymentTypeValue.types),
    locale: z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/),
    timeZone: z
      .string()
      .regex(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/)
      .max(100),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    reason: z.string().trim().min(1).max(1000),
    observedOn: z.string().refine(CalendarDateValue.isValid),
    recordedAt: z.number().int().nonnegative(),
  })
  .readonly()
type Props = z.infer<typeof schema>

/** 確認した会社文脈と最初の従業員の在籍事実を、初期化の宣言として固定する。 */
export class CompanyBootstrapEntity {
  /** 最上位の組織を始める日。会社の始まりは尋ねないので、過去の在籍や組織を後から足せるよう、十分に古い日にする。 */
  private static readonly ROOT_STARTS_ON = CalendarDateValue.restore("1970-01-01")

  readonly commandId
  readonly accountId
  readonly employeeCode
  readonly employeeName
  readonly organizationName
  readonly representativeName
  readonly initialResponsibilities
  readonly effectiveOn
  readonly employmentType
  readonly locale
  readonly timeZone
  readonly fiscalYearStartMonth
  readonly reason
  readonly observedOn
  readonly recordedAt

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.accountId = props.accountId
    this.employeeCode = props.employeeCode
    this.employeeName = props.employeeName
    this.organizationName = props.organizationName
    this.representativeName = props.representativeName
    this.initialResponsibilities = props.initialResponsibilities
    this.effectiveOn = props.effectiveOn
    this.employmentType = props.employmentType
    this.locale = props.locale
    this.timeZone = props.timeZone
    this.fiscalYearStartMonth = props.fiscalYearStartMonth
    this.reason = props.reason
    this.observedOn = props.observedOn
    this.recordedAt = props.recordedAt
    Object.freeze(this)
  }
  static create(props: z.input<typeof schema>): CompanyBootstrapEntity | CompanyValidationError {
    const parsed = schema.safeParse(props)

    if (!parsed.success) {
      return new CompanyValidationError(
        "初期登録の内容が不正です",
        "invalid_company_bootstrap_input",
        { cause: parsed.error },
      )
    }

    if (
      parsed.data.effectiveOn < CompanyBootstrapEntity.ROOT_STARTS_ON ||
      parsed.data.effectiveOn > parsed.data.observedOn ||
      [
        parsed.data.employeeName,
        parsed.data.employeeCode,
        parsed.data.organizationName,
        parsed.data.representativeName,
        parsed.data.reason,
      ].some((value) => value.includes("\0"))
    ) {
      return new CompanyValidationError(
        "現在在籍している最初の従業員の事実を指定してください",
        "invalid_company_bootstrap_input",
      )
    }

    try {
      new Intl.DateTimeFormat(parsed.data.locale, { timeZone: parsed.data.timeZone }).format(
        parsed.data.recordedAt,
      )
    } catch (cause) {
      return new CompanyValidationError(
        "会社の言語またはtimezoneが不正です",
        "invalid_company_bootstrap_input",
        { cause },
      )
    }

    return new CompanyBootstrapEntity(parsed.data)
  }

  /** 最上位の組織。 */
  rootOf(employeeId: string): OrganizationUnitPeriodValue {
    return new OrganizationUnitPeriodValue({
      periodId: WorkforceIdValue.restore("period", CompanyIdValue.derive("root", employeeId)),
      revision: 1,
      startsOn: CompanyBootstrapEntity.ROOT_STARTS_ON,
      endsOn: null,
      organizationUnitId: WorkforceIdValue.restore(
        "organization_unit",
        CompanyIdValue.derive("root-unit", employeeId),
      ),
      code: "COMPANY",
      officialName: this.organizationName,
      kind: "COMPANY",
      parentOrganizationUnitId: null,
    })
  }

  /** 台帳の最初の版。会社の情報、最上位の組織、最初の従業員とその雇用、主務、確かめた日からの責任。 */
  resourcesOf(employeeId: string): ReadonlyArray<CompanyResourceDraft> {
    const root = this.rootOf(employeeId)

    const profile = this.draft("company-profile", "company-profile:default", this.observedOn, {
      displayName: this.organizationName,
      representativeName: this.representativeName,
      locale: this.locale,
      timeZone: this.timeZone,
      fiscalYearStartMonth: this.fiscalYearStartMonth,
    })

    const employment = this.draft(
      "employment",
      CompanyIdValue.derive("employment", employeeId),
      this.effectiveOn,
      { employeeId, employmentType: this.employmentType, status: "ACTIVE" },
    )

    const assignment = this.draft(
      "assignment",
      CompanyIdValue.derive("assignment", employeeId),
      this.effectiveOn,
      {
        employeeId,
        employmentId: employment.id,
        organizationUnitId: root.organizationUnitId,
        assignmentType: "PRIMARY",
        positionTitle: null,
      },
    )

    return [
      profile,
      root.toDraft(),
      ...new NewEmployeeResourcesService().create({
        employeeId,
        officialName: this.employeeName,
        employeeCode: this.employeeCode,
        email: null,
        startsOn: this.effectiveOn,
        account: { id: this.accountId, startsOn: this.observedOn },
      }),
      employment,
      assignment,
      ...this.responsibilitiesOf(employeeId, root.organizationUnitId),
    ]
  }

  private responsibilitiesOf(
    employeeId: string,
    organizationUnitId: string,
  ): ReadonlyArray<CompanyResourceDraft> {
    if (this.initialResponsibilities.length === 0) {
      return []
    }

    const scope = this.draft(
      "authority-scope",
      CompanyIdValue.derive("authority-scope", employeeId),
      this.observedOn,
      { scopeType: "organization-unit", scopeId: organizationUnitId },
    )

    return [
      scope,
      ...this.initialResponsibilities.flatMap((code) => {
        const responsibility = this.draft(
          "responsibility",
          CompanyIdValue.derive("responsibility", code, employeeId),
          this.observedOn,
          { code, officialName: code },
        )

        const holder = this.draft(
          "responsibility-assignment",
          CompanyIdValue.derive("responsibility-assignment", code, employeeId),
          this.observedOn,
          {
            responsibilityId: responsibility.id,
            authorityScopeId: scope.id,
            holderType: "employee",
            holderId: employeeId,
            delegationAllowed: false,
          },
        )

        return [responsibility, holder]
      }),
    ]
  }

  private draft(
    type: CompanyResourceDraft["type"],
    id: string,
    startsOn: CompanyResourceDraft["effectiveFrom"],
    attributes: CompanyResourceDraft["attributes"],
  ): CompanyResourceDraft {
    return {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type,
      id,
      revision: 1,
      state: "active",
      effectiveFrom: startsOn,
      effectiveTo: null,
      attributes,
    }
  }
}
