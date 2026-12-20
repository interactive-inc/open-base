import {
  shareholderLinkCommandSchema,
  type ShareholderLinkCommand,
} from "@open-base/core/governance/shareholder/domain/shareholder-command"

export type ShareholderLinkFailure =
  | "shareholder_link_revision_conflict"
  | "shareholder_human_decision_required"
  | "shareholder_link_unchanged"

/**
 * 名簿の記載と社外の人物か組織との結び付けの版。人が本人のセッションで根拠とともに記録し、名前や住所の一致では
 * 結び付けない。結び付けの無い記載を外す版と、同じ相手へ結び直す版は記録しない。
 */
export class ShareholderLinkEntity {
  private constructor(readonly snapshot: Readonly<ShareholderLinkCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: ShareholderLinkCommand | null,
    input: ShareholderLinkCommand,
    context: Readonly<{ decidedByHuman: boolean }>,
  ): ShareholderLinkEntity | ShareholderLinkFailure {
    const next = Object.freeze(shareholderLinkCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "shareholder_link_revision_conflict"
    if (!context.decidedByHuman) return "shareholder_human_decision_required"
    if (JSON.stringify(previous?.subject ?? null) === JSON.stringify(next.subject))
      return "shareholder_link_unchanged"
    return new ShareholderLinkEntity(next)
  }
}
