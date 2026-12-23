import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import { CheckIncidentCorrectionService } from "@open-base/core/compliance/incident/domain/services/check-incident-correction.service"

const checkIncidentCorrectionService = new CheckIncidentCorrectionService()

type IncidentReportContext = Readonly<{
  now: Date
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
  status: IncidentEntity["status"]
  discoveredAt: string
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: IncidentReportEntity | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>

type IncidentReportRecipient = {
  type: "other" | "regulator" | "affected_people"
  description: string | null
}
type IncidentReportContent =
  | { type: "attachment"; attachment_id: string; sha256: string }
  | { type: "text_hash"; sha256: string }

type Props = Readonly<{
  id: string
  incidentId: string
  kind: "other" | "preliminary_report" | "final_report" | "gdpr_notification" | "person_notice"
  recipient: IncidentReportRecipient
  sentAt: string
  content: IncidentReportContent
  note: string | null
  correctsId: string | null
}>

/**
 * 報告と通知を送った記録。人が本人のセッションで記録する。速報、確報、GDPRの通知は委員会か監督機関へ、本人への
 * 通知は本人へ送ったものに限り、その他の相手には宛先の説明が要る。送った日時は発見した日時より前にも今より後にも
 * しない。追記だけで、訂正は同じ事故の同じ種類の記録を一度だけ指す新しい記録で、元の記録は残す。送るのはこの基盤
 * の外で、ここからは何も送らない。
 */
export class IncidentReportEntity {
  /** 報告の種類ごとに許す相手。 */
  private static readonly RECIPIENTS: Readonly<Record<Props["kind"], readonly string[]>> = {
    preliminary_report: ["regulator"],
    final_report: ["regulator"],
    gdpr_notification: ["regulator"],
    person_notice: ["affected_people"],
    other: ["regulator", "affected_people", "other"],
  }

  readonly id
  readonly incidentId
  readonly kind
  readonly recipient
  readonly sentAt
  readonly content
  readonly note
  readonly correctsId

  private constructor(props: Props) {
    this.id = props.id
    this.incidentId = props.incidentId
    this.kind = props.kind
    this.recipient = props.recipient
    this.sentAt = props.sentAt
    this.content = props.content
    this.note = props.note
    this.correctsId = props.correctsId
    Object.freeze(this)
  }

  static append(
    command: IncidentReportChange,
    context: IncidentReportContext,
  ): IncidentReportEntity | ApplicationError {
    if (!context.decidedByHuman) {
      return new ForbiddenError("incident_human_decision_required")
    }

    if (context.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (
      !IncidentReportEntity.RECIPIENTS[command.kind].includes(command.recipient.type) ||
      (command.recipient.type === "other" && command.recipient.description === null)
    ) {
      return new ConflictError("incident_report_recipient_invalid")
    }

    const sentAt = Date.parse(command.sent_at)

    if (sentAt > context.now.getTime()) {
      return new ConflictError("incident_report_sent_in_future")
    }

    if (sentAt < Date.parse(context.discoveredAt)) {
      return new ConflictError("incident_report_sent_before_discovery")
    }

    const report = IncidentReportEntity.from(command)
    const correction = checkIncidentCorrectionService.checkIncidentCorrection(report, context)

    if (correction) {
      return correction
    }

    return report
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときにも使う。 */
  static from(command: IncidentReportChange) {
    return new IncidentReportEntity({
      id: command.id,
      incidentId: command.incident_id,
      kind: command.kind,
      recipient: command.recipient,
      sentAt: command.sent_at,
      content: command.content,
      note: command.note,
      correctsId: command.corrects_id,
    })
  }

  /** 同じ冪等キーで送られた内容が、この記録と同じか。 */
  isSameAs(command: IncidentReportChange) {
    return sameJson(this, IncidentReportEntity.from(command))
  }
}
