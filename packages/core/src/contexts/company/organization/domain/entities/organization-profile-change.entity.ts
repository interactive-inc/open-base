import { z } from "zod"
import { OrganizationProfileVersionValue } from "@open-base/core/company/organization/domain/values/organization-profile-version.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"

const schema = z
  .object({
    commandId: z.string().regex(/^\S{1,255}$/),
    actorAccountId: z.string().regex(/^\S{1,255}$/),
    name: z.string().trim().min(1).max(2000),
    representativeName: z.string().trim().min(1).max(2000),
    locale: z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/),
    timeZone: z.string().regex(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/),
    fiscalYearStartMonth: z.number().int().min(1).max(12),
    reason: z.string().trim().min(1).max(2000),
    observedOn: z.string().date(),
    recordedAt: z.number().int().nonnegative(),
  })
  .readonly()
type Props = z.infer<typeof schema> & Readonly<{ version: OrganizationProfileVersionValue }>

/** 表示した版に対する会社情報の変更を、確認済みの宣言として固定する。 */
export class OrganizationProfileChangeEntity {
  readonly commandId
  readonly actorAccountId
  readonly name
  readonly representativeName
  readonly locale
  readonly timeZone
  readonly fiscalYearStartMonth
  readonly version: OrganizationProfileVersionValue
  readonly reason
  readonly observedOn
  readonly recordedAt

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.actorAccountId = props.actorAccountId
    this.name = props.name
    this.representativeName = props.representativeName
    this.locale = props.locale
    this.timeZone = props.timeZone
    this.fiscalYearStartMonth = props.fiscalYearStartMonth
    this.version = props.version
    this.reason = props.reason
    this.observedOn = props.observedOn
    this.recordedAt = props.recordedAt
    Object.freeze(this)
  }
  static create(
    props: Omit<Props, "version"> &
      Readonly<{ version: Parameters<typeof OrganizationProfileVersionValue.create>[0] }>,
  ): OrganizationProfileChangeEntity | CompanyValidationError {
    const parsed = schema.safeParse(props)

    if (!parsed.success) {
      return new CompanyValidationError(
        "会社情報の入力が不正です",
        "invalid_organization_profile",
        { cause: parsed.error },
      )
    }

    const version = OrganizationProfileVersionValue.create(props.version)

    if (version instanceof Error) {
      return new CompanyValidationError(
        "会社情報の入力が不正です",
        "invalid_organization_profile",
        { cause: version },
      )
    }

    if (
      (version.resourceId === null) !== (version.resourceRevision === 0) ||
      [parsed.data.name, parsed.data.representativeName, parsed.data.reason].some((text) =>
        text.includes("\0"),
      )
    ) {
      return new CompanyValidationError(
        "表示した会社情報の版を指定してください",
        "invalid_organization_profile",
      )
    }

    try {
      new Intl.DateTimeFormat(parsed.data.locale, { timeZone: parsed.data.timeZone }).format(
        parsed.data.recordedAt,
      )
    } catch (cause) {
      return new CompanyValidationError(
        "会社の言語またはtimezoneが不正です",
        "invalid_organization_profile",
        { cause },
      )
    }

    return new OrganizationProfileChangeEntity({ ...parsed.data, version })
  }
  toResourceChange() {
    return CompanyChangeValue.create({
      commandId: this.commandId,
      actorAccountId: this.actorAccountId,
      expectedRevision: this.version.organizationRevision,
      reason: this.reason,
      recordedAt: this.recordedAt,
      resources: [
        {
          organizationId: this.version.organizationId,
          type: "company-profile",
          id: this.version.resourceId ?? "company-profile:default",
          revision: this.version.resourceRevision + 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(this.version.effectiveOn),
          effectiveTo:
            this.version.effectiveTo === null
              ? null
              : CalendarDateValue.restore(this.version.effectiveTo),
          attributes: {
            displayName: this.name,
            representativeName: this.representativeName,
            locale: this.locale,
            timeZone: this.timeZone,
            fiscalYearStartMonth: this.fiscalYearStartMonth,
          },
        },
      ],
    })
  }
}
