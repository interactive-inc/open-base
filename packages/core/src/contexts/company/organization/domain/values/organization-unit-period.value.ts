import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

type OrganizationUnitKind = "COMPANY" | "DIVISION" | "DEPARTMENT" | "TEAM" | "OTHER"

type Props = Readonly<{
  periodId: WorkforcePeriodId
  revision: number
  startsOn: CalendarDate
  endsOn: CalendarDate | null
  organizationUnitId: OrganizationUnitId
  code: string
  officialName: string
  kind: OrganizationUnitKind
  parentOrganizationUnitId: OrganizationUnitId | null
}>

/**
 * 組織単位の名称、分類、親子関係の有効期間。台帳の一つの記録が一つの期間になる。
 * 訂正は同じ periodId の新しい版、改組は新しい periodId として追記する。
 */
export class OrganizationUnitPeriodValue {
  private static readonly KINDS: ReadonlyArray<string> = [
    "COMPANY",
    "DIVISION",
    "DEPARTMENT",
    "TEAM",
    "OTHER",
  ]

  readonly periodId: Props["periodId"]
  readonly revision: Props["revision"]
  readonly startsOn: Props["startsOn"]
  readonly endsOn: Props["endsOn"]
  readonly organizationUnitId: Props["organizationUnitId"]
  readonly code: Props["code"]
  readonly officialName: Props["officialName"]
  readonly kind: Props["kind"]
  readonly parentOrganizationUnitId: Props["parentOrganizationUnitId"]

  constructor(props: Props) {
    this.periodId = props.periodId
    this.revision = props.revision
    this.startsOn = props.startsOn
    this.endsOn = props.endsOn
    this.organizationUnitId = props.organizationUnitId
    this.code = props.code
    this.officialName = props.officialName
    this.kind = props.kind
    this.parentOrganizationUnitId = props.parentOrganizationUnitId
    Object.freeze(this)
  }

  private static isKind(value: string): value is OrganizationUnitKind {
    return OrganizationUnitPeriodValue.KINDS.includes(value)
  }

  /** 組織単位の版から期間を作る。取り消した版、項目が欠けた版、形の違う識別子は受け取らない。 */
  static fromResource(resource: ResourceRevisionValue): OrganizationUnitPeriodValue | null {
    if (resource.type !== "organization-unit" || resource.state === "void") {
      return null
    }

    const organizationUnitId = resource.readText("organizationUnitId")
    const code = resource.readText("code")
    const officialName = resource.readText("officialName")
    const kind = resource.readText("kind")
    const parentOrganizationUnitId = resource.readNullableText("parentOrganizationUnitId")

    if (
      organizationUnitId === null ||
      code === null ||
      officialName === null ||
      kind === null ||
      !OrganizationUnitPeriodValue.isKind(kind) ||
      parentOrganizationUnitId === undefined
    ) {
      return null
    }

    try {
      return new OrganizationUnitPeriodValue({
        periodId: WorkforceIdValue.restore("period", resource.id),
        revision: resource.revision,
        startsOn: resource.effectiveFrom,
        endsOn: resource.effectiveTo,
        organizationUnitId: WorkforceIdValue.restore("organization_unit", organizationUnitId),
        code,
        officialName,
        kind,
        parentOrganizationUnitId:
          parentOrganizationUnitId === null
            ? null
            : WorkforceIdValue.restore("organization_unit", parentOrganizationUnitId),
      })
    } catch {
      return null
    }
  }

  /** 名称か親を直した、次の版。 */
  revise(
    props: Pick<Props, "officialName" | "parentOrganizationUnitId">,
  ): OrganizationUnitPeriodValue {
    return new OrganizationUnitPeriodValue({ ...this, ...props, revision: this.revision + 1 })
  }

  /** 台帳に足す版。 */
  toDraft(): CompanyResourceDraft {
    return {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "organization-unit",
      id: this.periodId,
      revision: this.revision,
      state: "active",
      effectiveFrom: this.startsOn,
      effectiveTo: this.endsOn,
      attributes: {
        organizationUnitId: this.organizationUnitId,
        code: this.code,
        officialName: this.officialName,
        kind: this.kind,
        parentOrganizationUnitId: this.parentOrganizationUnitId,
      },
    }
  }

  /** その日で閉じる版。始まる日に閉じれば、期間そのものを取り消す。 */
  toClosedDraft(on: CalendarDate): CompanyResourceDraft {
    return {
      ...this.toDraft(),
      revision: this.revision + 1,
      ...(this.startsOn === on ? { state: "void" as const } : { effectiveTo: on }),
    }
  }
}
