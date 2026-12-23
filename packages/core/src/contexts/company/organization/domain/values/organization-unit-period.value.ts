import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { WorkforcePeriod } from "@open-base/core/company/workforce/domain/values/workforce-period.value"

type OrganizationUnitKind = "COMPANY" | "DIVISION" | "DEPARTMENT" | "TEAM" | "OTHER"

type Props = WorkforcePeriod &
  Readonly<{
    organizationUnitId: OrganizationUnitId
    code: string
    officialName: string
    kind: OrganizationUnitKind
    parentOrganizationUnitId: OrganizationUnitId | null
  }>

/**
 * 組織単位の名称、分類、親子関係の有効期間。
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

  /**
   * 公開履歴から組み立てた組織単位の期間は人事の発令を持たない。記録した操作の欄には、
   * どの発令とも重ならない決まった UUID を入れる。
   */
  private static readonly RESOURCE_ACTION_ID = CompanyIdValue.derive(
    "personnel-action",
    "company-resource",
  )

  readonly periodId: Props["periodId"]
  readonly revision: Props["revision"]
  readonly startsOn: Props["startsOn"]
  readonly endsOn: Props["endsOn"]
  readonly isVoid: Props["isVoid"]
  readonly recordedByActionId: Props["recordedByActionId"]
  readonly recordedAt: Props["recordedAt"]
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
    this.isVoid = props.isVoid
    this.recordedByActionId = props.recordedByActionId
    this.recordedAt = props.recordedAt
    this.organizationUnitId = props.organizationUnitId
    this.code = props.code
    this.officialName = props.officialName
    this.kind = props.kind
    this.parentOrganizationUnitId = props.parentOrganizationUnitId
    Object.freeze(this)
  }

  static isKind(value: string): value is OrganizationUnitKind {
    return OrganizationUnitPeriodValue.KINDS.includes(value)
  }

  /** 公開した組織単位の版から期間を作る。項目が欠けた版や形の違う識別子は受け取らない。 */
  static fromResource(resource: ResourceRevisionValue): OrganizationUnitPeriodValue | null {
    if (resource.type !== "organization-unit") {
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
        isVoid: resource.state === "void",
        recordedByActionId: WorkforceIdValue.restore(
          "personnel_action",
          OrganizationUnitPeriodValue.RESOURCE_ACTION_ID,
        ),
        recordedAt: 0,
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
}
