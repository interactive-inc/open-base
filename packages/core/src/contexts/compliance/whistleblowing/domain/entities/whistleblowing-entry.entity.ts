import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import {
  WhistleblowingEntryValue,
  type WhistleblowingEntry,
} from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-entry.value"

/** 訂正する記録を読んだ結果。 */
type WhistleblowingCorrection = Readonly<{
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: WhistleblowingEntry | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

type Props = Readonly<{
  id: string
  reportId: string
  kind: "investigation" | "corrective_measure" | "reporter_notice"
  occurredOn: string
  body: string
  correctsId: string | null
}>

/**
 * 担当者の記録の一件。調査の経過、是正の措置、通報者への通知を追記だけで残す。行った日を会社の今日より後にしない。
 * 訂正は同じ通報の同じ種類の記録を一度だけ指す新しい記録で、元の記録は残す。
 */
export class WhistleblowingEntryEntity {
  readonly id
  readonly reportId
  readonly kind
  readonly occurredOn
  readonly body
  readonly correctsId

  private constructor(props: Props) {
    this.id = props.id
    this.reportId = props.reportId
    this.kind = props.kind
    this.occurredOn = props.occurredOn
    this.body = props.body
    this.correctsId = props.correctsId
    Object.freeze(this)
  }

  static append(
    input: WhistleblowingEntry,
    context: WhistleblowingCorrection & Readonly<{ today: string }>,
  ): WhistleblowingEntryEntity | ApplicationError {
    const next = new WhistleblowingEntryValue(input)

    if (next.occurred_on > context.today) {
      return new ConflictError("whistleblowing_entry_in_future")
    }

    if (next.corrects_id !== null) {
      const corrected = context.corrected

      if (!corrected || corrected.report_id !== next.report_id || corrected.id === next.id) {
        return new NotFoundError("whistleblowing_correction_not_found")
      }

      if (corrected.kind !== next.kind) {
        return new ConflictError("whistleblowing_correction_kind_mismatch")
      }

      if (context.alreadyCorrected) {
        return new ConflictError("whistleblowing_already_corrected")
      }
    }

    return new WhistleblowingEntryEntity({
      id: next.id,
      reportId: next.report_id,
      kind: next.kind,
      occurredOn: next.occurred_on,
      body: next.body,
      correctsId: next.corrects_id,
    })
  }
}
