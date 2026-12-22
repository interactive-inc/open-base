import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  TooManyRequestsError,
  ValidationError,
} from "@open-base/core/lib/errors"
import type { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { WhistleblowingReportEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import type { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import type { WhistleblowingReporterMessageRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import type { WhistleblowingFollowUpLimitAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-follow-up-limit.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { FollowUpCodeValue } from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"

type Deps = Readonly<{
  sealer: JsonSealerPort
  today: string
  eventsRepository: WhistleblowingAccessEventRepository
  nowMs: number

  reportsRepository: WhistleblowingReportRepository
  messagesRepository: WhistleblowingReporterMessageRepository
  whistleblowingFollowUpLimitAdapter: WhistleblowingFollowUpLimitAdapter
}>

type Props = Readonly<{
  code: string
  message: string | null
  personnel_action_ids: string[]
  key: string | null
}>

/**
 * 確認の番号で通報の状態と通報者への通知を返し、本文か人事の発令の識別子があれば情報を足す。番号を誤った試行は
 * 時刻だけを数え、窓の中の誤りが上限に達していれば正しい番号でも断る。情報を足すときは冪等キーを求め、同じキーの
 * 再送は足した情報の番号を返し、内容が違えば拒否する。足す情報は暗号化して残し、暗号化できないか通知の本文を開けなければ
 * `whistleblowing_content_unavailable` を返す。
 */
export class FollowUpWhistleblowingReport {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (await this.deps.whistleblowingFollowUpLimitAdapter.isLimited(this.deps.nowMs)) {
      return new TooManyRequestsError("follow_up_limited")
    }

    const code = FollowUpCodeValue.parse(props.code)
    const report = code ? await this.deps.reportsRepository.findByCode(await code.digest()) : null

    if (!report) {
      await this.deps.whistleblowingFollowUpLimitAdapter.recordFailure(this.deps.nowMs)

      return new NotFoundError("follow_up_code_invalid")
    }

    // 足す前に通報の中身と通知を今の鍵で開けることを確かめ、開けなければ足さない。
    const view = await this.deps.reportsRepository.reporterView(report.id, this.deps.sealer)

    if (view instanceof ApplicationError) {
      return view
    }

    const adds = props.message !== null || props.personnel_action_ids.length > 0
    let added: { sequence: number } | null = null

    if (adds) {
      if (props.key === null) {
        return new ValidationError("idempotency_key_required")
      }

      const keySha256 = await FollowUpCodeValue.sha256Hex(`message:${props.key}`)

      const content = {
        message: props.message,
        personnel_action_ids: props.personnel_action_ids,
      }

      // 中身のハッシュに冪等キーを混ぜ、表を読めても中身を推し当てて確かめられないようにする。
      const digest = await FollowUpCodeValue.sha256Hex(
        JSON.stringify({ key: props.key, report_id: report.id, ...content }),
      )

      const replayed = async () => {
        const replay = await this.deps.reportsRepository.findReplay(keySha256, this.deps.today)

        if (!replay) {
          return null
        }

        return replay.target === "message" &&
          replay.reportId === report.id &&
          replay.digest === digest &&
          replay.sequence !== null
          ? { sequence: replay.sequence }
          : new ConflictError("idempotency_key_reused")
      }

      const prior = await replayed()

      if (prior instanceof ApplicationError) {
        return prior
      }

      if (prior) {
        added = prior
      } else {
        const sequence = await this.deps.messagesRepository.nextSequence(report.id)

        const result = await this.deps.messagesRepository.append(
          {
            reportId: report.id,
            sequence,
            receivedOn: this.deps.today,
            content,
            keySha256,
            digest,
            expiresOn: WhistleblowingReportEntity.keyExpiresOn(this.deps.today),
            purge: this.deps.reportsRepository.purgeExpiredKeys(this.deps.today),
            effects: [
              this.deps.eventsRepository.prepare({
                actor: "reporter",
                occurredOn: this.deps.today,
                action: "message_added",
                reportId: report.id,
                records: [{ type: "reporter_message", id: report.id, revision: sequence }],
              }),
            ],
          },
          this.deps.sealer,
        )

        if (result instanceof ApplicationError && result.code === "idempotency_conflict") {
          const again = await replayed()

          if (again === null) {
            return new ConflictError("idempotency_key_reused")
          }

          if (again instanceof ApplicationError) {
            return again
          }

          added = again
        } else if (result instanceof ApplicationError) {
          return result
        } else {
          added = { sequence }
        }
      }
    } else {
      await this.deps.reportsRepository.recordFollowUp([
        this.deps.eventsRepository.prepare({
          actor: "reporter",
          occurredOn: this.deps.today,
          action: "followed_up",
          reportId: report.id,
          records: [{ type: "report", id: report.id, revision: 0 }],
        }),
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
}
