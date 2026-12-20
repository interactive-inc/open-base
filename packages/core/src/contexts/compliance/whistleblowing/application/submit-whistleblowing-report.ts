import {
  whistleblowingSubmissionSchema,
  type WhistleblowingSubmission,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { WhistleblowingReportEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import {
  FollowUpCodeValue,
  sha256Hex,
} from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"
import type { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"

type Context = Readonly<{
  reports: Pick<WhistleblowingReportRepository, "findReplay" | "submit">
}>

/** 合成側が用意する値。どれも送った人を指さない。 */
export type WhistleblowingIntakePreparation = Readonly<{
  /** 会社の今日。受け付けた日として残す。 */
  today: string
  /** 冪等キーを消す日。 */
  expiresOn: string
  newId: () => string
  random: (length: number) => Uint8Array
  /** 受け付けたことの監査の一行。通報者の行として、日と通報の識別子だけを持つ。 */
  record: (reportId: string) => D1PreparedStatement
}>

export type WhistleblowingReceipt = Readonly<{
  received_on: string
  /** 確認の番号。応答が届かなかったときのために、冪等キーの期限までは同じキーの再送にも同じ番号を返す。 */
  follow_up_code: string
  replayed: boolean
}>

/**
 * 通報と相談を受け付ける。送った人のアカウント、主体、セッション、IPアドレスは受け取らず残さない。確認の番号を作って
 * ハッシュを残し、番号は冪等キーから作った鍵で暗号化して冪等キーの期限まで残す。同じ冪等キーの再送は同じ番号と
 * 受け付けた日を返し、内容が違えば拒否する。中身は暗号化して残し、暗号化できなければ受け付けずに
 * `whistleblowing_content_unavailable` を返す。
 */
export async function submitWhistleblowingReport(
  c: Context,
  input: WhistleblowingSubmission,
  key: string,
  preparation: WhistleblowingIntakePreparation,
): Promise<
  WhistleblowingReceipt | "idempotency_key_reused" | "whistleblowing_content_unavailable"
> {
  const report = WhistleblowingReportEntity.receive(input)
  const keySha256 = await sha256Hex(`submission:${key}`)
  // 中身のハッシュに冪等キーを混ぜ、表を読めても中身を推し当てて確かめられないようにする。
  const digest = await sha256Hex(
    JSON.stringify({ key, submission: whistleblowingSubmissionSchema.parse(input) }),
  )
  const replayed = async () => {
    const replay = await c.reports.findReplay(keySha256, preparation.today)
    if (!replay) return null
    if (replay.target !== "submission" || replay.digest !== digest || replay.sealedCode === null)
      return "idempotency_key_reused" as const
    const sealed = await FollowUpCodeValue.unseal(replay.sealedCode, key)
    if (!sealed) return "idempotency_key_reused" as const
    return { received_on: replay.receivedOn, follow_up_code: sealed.display(), replayed: true }
  }
  const prior = await replayed()
  if (prior) return prior
  const code = FollowUpCodeValue.generate(preparation.random)
  const id = preparation.newId()
  const result = await c.reports.submit({
    id,
    report,
    receivedOn: preparation.today,
    codeSha256: await code.digest(),
    sealedCode: await code.seal(key),
    keySha256,
    digest,
    expiresOn: preparation.expiresOn,
    effects: [preparation.record(id)],
  })
  if (result === "whistleblowing_content_unavailable") return result
  if (result === "idempotency_conflict") return (await replayed()) ?? "idempotency_key_reused"
  return { received_on: preparation.today, follow_up_code: code.display(), replayed: false }
}
