import {
  inquiryErasureCommandSchema,
  type InquiryErasureCommand,
  type InquiryStatus,
} from "@open-base/core/support/inquiry/domain/inquiry-command"

export type InquiryErasureFailure =
  | "inquiry_retention_unset"
  | "inquiry_not_closed"
  | "inquiry_retention_not_elapsed"

/** 消去を判断するときに読む、問い合わせの最新の版。 */
export type InquiryErasureTarget = Readonly<{
  revision: number
  status: InquiryStatus
  /** 最新の版を記録した会社の日付。終了した問い合わせでは、終了した日になる。 */
  recordedOn: string
}>

/** 日付に日数を足す。 */
export function addDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/**
 * 問い合わせの内容の消去。保存期間による消去は、終了した問い合わせで、終了した日から保存期間の日数を過ぎたものに
 * 限る。保存期間が設定されていなければ消さない。個人番号が紛れ込んだ問い合わせは、状態と期間によらず消せる。
 */
export class InquiryErasureEntity {
  private constructor(
    readonly command: Readonly<InquiryErasureCommand>,
    readonly target: InquiryErasureTarget,
  ) {
    Object.freeze(this)
  }

  static plan(
    input: InquiryErasureCommand,
    target: InquiryErasureTarget,
    today: string,
    retentionDays: number | null,
  ): InquiryErasureEntity | InquiryErasureFailure {
    const command = inquiryErasureCommandSchema.parse(input)
    if (command.basis === "retention_expired") {
      if (retentionDays === null) return "inquiry_retention_unset"
      if (target.status !== "closed") return "inquiry_not_closed"
      if (addDays(target.recordedOn, retentionDays) > today) return "inquiry_retention_not_elapsed"
    }
    return new InquiryErasureEntity(command, target)
  }
}
