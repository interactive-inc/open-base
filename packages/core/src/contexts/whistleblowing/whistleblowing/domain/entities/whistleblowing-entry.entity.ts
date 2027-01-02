import { ConflictError, NotFoundError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { WhistleblowingEntryValue } from "@open-base/core/whistleblowing/whistleblowing/domain/values/whistleblowing-entry.value"

/** 訂正する記録を読んだ結果。 */
type WhistleblowingCorrection = Readonly<{
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: WhistleblowingEntryEntity | null | undefined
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

  /** 確かめ終えた内容をそのまま持つ記録。保存した記録を読み戻すときにも使う。 */
  static from(command: WhistleblowingEntryValue): WhistleblowingEntryEntity {
    return new WhistleblowingEntryEntity({
      id: command.id,
      reportId: command.report_id,
      kind: command.kind,
      occurredOn: command.occurred_on,
      body: command.body,
      correctsId: command.corrects_id,
    })
  }

  static append(
    command: WhistleblowingEntryValue,
    context: WhistleblowingCorrection & Readonly<{ today: string }>,
  ): WhistleblowingEntryEntity | ApplicationError {
    const entry = WhistleblowingEntryEntity.from(command)

    if (entry.occurredOn > context.today) {
      return new ConflictError("whistleblowing_entry_in_future")
    }

    if (entry.correctsId === null) {
      return entry
    }

    if (
      !context.corrected ||
      context.corrected.reportId !== entry.reportId ||
      context.corrected.id === entry.id
    ) {
      return new NotFoundError("whistleblowing_correction_not_found")
    }

    if (context.corrected.kind !== entry.kind) {
      return new ConflictError("whistleblowing_correction_kind_mismatch")
    }

    if (context.alreadyCorrected) {
      return new ConflictError("whistleblowing_already_corrected")
    }

    return entry
  }

  /** 同じ内容の要求か。冪等キーの再送を見分けるために使う。 */
  isSameAs(command: WhistleblowingEntryValue) {
    return sameJson(this, WhistleblowingEntryEntity.from(command))
  }
}
