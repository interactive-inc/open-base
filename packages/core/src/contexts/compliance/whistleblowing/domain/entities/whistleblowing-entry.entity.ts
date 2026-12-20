import {
  whistleblowingEntrySchema,
  type WhistleblowingEntry,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"

export type WhistleblowingEntryFailure =
  | "whistleblowing_entry_in_future"
  | "whistleblowing_correction_not_found"
  | "whistleblowing_correction_kind_mismatch"
  | "whistleblowing_already_corrected"

/** 訂正する記録を読んだ結果。 */
export type WhistleblowingCorrection = Readonly<{
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: WhistleblowingEntry | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

/**
 * 担当者の記録の一件。調査の経過、是正の措置、通報者への通知を追記だけで残す。行った日を会社の今日より後にしない。
 * 訂正は同じ通報の同じ種類の記録を一度だけ指す新しい記録で、元の記録は残す。
 */
export class WhistleblowingEntryEntity {
  private constructor(readonly snapshot: Readonly<WhistleblowingEntry>) {
    Object.freeze(this)
  }

  static append(
    input: WhistleblowingEntry,
    context: WhistleblowingCorrection & Readonly<{ today: string }>,
  ): WhistleblowingEntryEntity | WhistleblowingEntryFailure {
    const next = Object.freeze(whistleblowingEntrySchema.parse(input))
    if (next.occurred_on > context.today) return "whistleblowing_entry_in_future"
    if (next.corrects_id !== null) {
      const corrected = context.corrected
      if (!corrected || corrected.report_id !== next.report_id || corrected.id === next.id)
        return "whistleblowing_correction_not_found"
      if (corrected.kind !== next.kind) return "whistleblowing_correction_kind_mismatch"
      if (context.alreadyCorrected) return "whistleblowing_already_corrected"
    }
    return new WhistleblowingEntryEntity(next)
  }
}
