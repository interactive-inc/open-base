import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  kind: "individual" | "corporation"
  name: string
  address: string
  effectiveOn: string
  reason: string
}>

/**
 * 株主名簿の記載の版。氏名か名称と住所は名簿に書いたとおりに残す。区分は最初の版から変えず、有効日は前の版より前に
 * しない。社外の人物や従業員の記録とは結び付けず、結び付けても記載の値は変えない。
 */
export class ShareholderEntity {
  readonly id
  readonly baseRevision
  readonly kind
  readonly name
  readonly address
  readonly effectiveOn
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.kind = props.kind
    this.name = props.name
    this.address = props.address
    this.effectiveOn = props.effectiveOn
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: ShareholderChangeValue | null,
    input: ShareholderChangeValue,
  ): ShareholderEntity | ApplicationError {
    const next = new ShareholderChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("shareholder_revision_conflict")
    }

    if (previous && previous.kind !== next.kind) {
      return new ConflictError("shareholder_kind_fixed")
    }

    if (previous && next.effective_on < previous.effective_on) {
      return new ConflictError("shareholder_effective_backward")
    }

    return new ShareholderEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      kind: next.kind,
      name: next.name,
      address: next.address,
      effectiveOn: next.effective_on,
      reason: next.reason,
    })
  }
}
