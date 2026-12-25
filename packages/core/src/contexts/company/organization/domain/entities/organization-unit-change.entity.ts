import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { OrganizationUnitId } from "@open-base/core/company/kernel/domain/values/organization-unit-id.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Props = Readonly<{
  operationId: string
  /** 利用者が送った内容の指紋。同じ操作IDの再送かを見分ける。 */
  requestFingerprint: string
  organizationUnitId: OrganizationUnitId
  /** 確かめた組織の版。 */
  organizationRevision: number
  /** 台帳に足す変更。 */
  change: CompanyChangeValue
}>

type Draft = Omit<Props, "change"> &
  Readonly<{
    companyRevision: number
    unit: CompanyResourceDraft
    actorAccountId: string
    reason: string
    recordedAt: number
  }>

/** 一つの操作で、組織単位の期間に足す版。 */
export class OrganizationUnitChangeEntity {
  /** 保存先の表は小文字の UUID（版1〜8）だけを受ける。 */
  private static readonly OPERATION_ID =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

  readonly operationId
  readonly requestFingerprint
  readonly organizationUnitId
  readonly organizationRevision
  readonly change

  private constructor(props: Props) {
    this.operationId = props.operationId
    this.requestFingerprint = props.requestFingerprint
    this.organizationUnitId = props.organizationUnitId
    this.organizationRevision = props.organizationRevision
    this.change = props.change
    Object.freeze(this)
  }

  /** 利用者が送った操作のIDを確かめる。形の違うIDは、保存の前に入力の誤りとして返す。 */
  static hasValidOperationId(operationId: string): boolean {
    return OrganizationUnitChangeEntity.OPERATION_ID.test(operationId)
  }

  static create(props: Draft): OrganizationUnitChangeEntity | CompanyValidationError {
    const change = CompanyChangeValue.create({
      commandId: `legacy-org:${props.operationId}`,
      expectedRevision: props.companyRevision,
      actorAccountId: props.actorAccountId,
      reason: props.reason,
      recordedAt: props.recordedAt,
      resources: [props.unit],
    })

    return change instanceof Error
      ? new CompanyValidationError("組織単位が不正です", "invalid_change", { cause: change })
      : new OrganizationUnitChangeEntity({ ...props, change })
  }
}
