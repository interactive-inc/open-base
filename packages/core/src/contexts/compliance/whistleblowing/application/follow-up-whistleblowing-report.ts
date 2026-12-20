import {
  whistleblowingFollowUpSchema,
  type WhistleblowingFollowUp,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import {
  FollowUpCodeValue,
  sha256Hex,
} from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"
import type { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import type { WhistleblowingReporterMessageRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import type { WhistleblowingFollowUpLimitAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-follow-up-limit.adapter"
import type { WhistleblowingRecordReference } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"

type Context = Readonly<{
  reports: Pick<
    WhistleblowingReportRepository,
    "findByCode" | "findReplay" | "purgeExpiredKeys" | "recordFollowUp" | "reporterView"
  >
  messages: Pick<WhistleblowingReporterMessageRepository, "nextSequence" | "append">
  limit: Pick<WhistleblowingFollowUpLimitAdapter, "isLimited" | "recordFailure">
}>

/** 合成側が用意する値。どれも送った人を指さない。 */
export type WhistleblowingFollowUpPreparation = Readonly<{
  today: string
  expiresOn: string
  nowMs: number
  /** 通報者の行として、日と通報の識別子と記録の参照だけを持つ監査の一行。 */
  record: (
    action: "followed_up" | "message_added",
    reportId: string,
    records: ReadonlyArray<WhistleblowingRecordReference>,
  ) => D1PreparedStatement
}>

export type WhistleblowingFollowUpFailure =
  | "follow_up_limited"
  | "follow_up_code_invalid"
  | "idempotency_key_required"
  | "idempotency_key_reused"
  | "message_conflict"
  | "whistleblowing_content_unavailable"

/**
 * 確認の番号で通報の状態と通報者への通知を返し、本文か人事の発令の識別子があれば情報を足す。番号を誤った試行は
 * 時刻だけを数え、窓の中の誤りが上限に達していれば正しい番号でも断る。情報を足すときは冪等キーを求め、同じキーの
 * 再送は足した情報の番号を返し、内容が違えば拒否する。足す情報は暗号化して残し、暗号化できないか通知の本文を開けなければ
 * `whistleblowing_content_unavailable` を返す。
 */
export async function followUpWhistleblowingReport(
  c: Context,
  input: WhistleblowingFollowUp,
  key: string | null,
  preparation: WhistleblowingFollowUpPreparation,
) {
  const command = whistleblowingFollowUpSchema.parse(input)
  if (await c.limit.isLimited(preparation.nowMs)) return "follow_up_limited" as const
  const code = FollowUpCodeValue.parse(command.code)
  const report = code ? await c.reports.findByCode(await code.digest()) : null
  if (!report) {
    await c.limit.recordFailure(preparation.nowMs)
    return "follow_up_code_invalid" as const
  }
  // 足す前に通報の中身と通知を今の鍵で開けることを確かめ、開けなければ足さない。
  const view = await c.reports.reporterView(report.id)
  if (view instanceof Error) return "whistleblowing_content_unavailable" as const
  const adds = command.message !== null || command.personnel_action_ids.length > 0
  let added: { sequence: number } | null = null
  if (adds) {
    if (key === null) return "idempotency_key_required" as const
    const keySha256 = await sha256Hex(`message:${key}`)
    const content = {
      message: command.message,
      personnel_action_ids: command.personnel_action_ids,
    }
    // 中身のハッシュに冪等キーを混ぜ、表を読めても中身を推し当てて確かめられないようにする。
    const digest = await sha256Hex(JSON.stringify({ key, report_id: report.id, ...content }))
    const replayed = async () => {
      const replay = await c.reports.findReplay(keySha256, preparation.today)
      if (!replay) return null
      return replay.target === "message" &&
        replay.reportId === report.id &&
        replay.digest === digest &&
        replay.sequence !== null
        ? { sequence: replay.sequence }
        : ("idempotency_key_reused" as const)
    }
    const prior = await replayed()
    if (prior === "idempotency_key_reused") return prior
    if (prior) added = prior
    else {
      const sequence = await c.messages.nextSequence(report.id)
      const result = await c.messages.append({
        reportId: report.id,
        sequence,
        receivedOn: preparation.today,
        content,
        keySha256,
        digest,
        expiresOn: preparation.expiresOn,
        purge: c.reports.purgeExpiredKeys(preparation.today),
        effects: [
          preparation.record("message_added", report.id, [
            { type: "reporter_message", id: report.id, revision: sequence },
          ]),
        ],
      })
      if (result === "message_conflict" || result === "whistleblowing_content_unavailable")
        return result
      if (result === "idempotency_conflict") {
        const again = await replayed()
        if (again === null || again === "idempotency_key_reused")
          return "idempotency_key_reused" as const
        added = again
      } else added = { sequence }
    }
  } else {
    await c.reports.recordFollowUp([
      preparation.record("followed_up", report.id, [
        { type: "report", id: report.id, revision: 0 },
      ]),
    ])
  }
  return {
    kind: report.kind,
    received_on: report.receivedOn,
    status: view.status,
    notices: view.notices,
    added,
  }
}
