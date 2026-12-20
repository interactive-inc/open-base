import {
  shareholderCommandSchema,
  type ShareholderCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"

export type ShareholderFailure =
  | "shareholder_revision_conflict"
  | "shareholder_kind_fixed"
  | "shareholder_effective_backward"

/**
 * 株主名簿の記載の版。氏名か名称と住所は名簿に書いたとおりに残す。区分は最初の版から変えず、有効日は前の版より前に
 * しない。社外の人物や従業員の記録とは結び付けず、結び付けても記載の値は変えない。
 */
export class ShareholderEntity {
  private constructor(readonly snapshot: Readonly<ShareholderCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: ShareholderCommand | null,
    input: ShareholderCommand,
  ): ShareholderEntity | ShareholderFailure {
    const next = Object.freeze(shareholderCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "shareholder_revision_conflict"
    if (previous && previous.kind !== next.kind) return "shareholder_kind_fixed"
    if (previous && next.effective_on < previous.effective_on)
      return "shareholder_effective_backward"
    return new ShareholderEntity(next)
  }
}
