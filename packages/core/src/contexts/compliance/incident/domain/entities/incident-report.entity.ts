import { ConflictError, ForbiddenError, type ApplicationError } from "@open-base/core/lib/errors"
import { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import {
  CheckIncidentCorrectionService,
  type IncidentCorrection,
} from "@open-base/core/compliance/incident/domain/services/check-incident-correction.service"

const checkIncidentCorrectionService = new CheckIncidentCorrectionService()

type IncidentReportContext = IncidentCorrection<IncidentReportChange> &
  Readonly<{
    now: Date
    decidedByHuman: boolean
    status: IncidentChange["status"]
    incidentRevision: number
    discoveredAt: string
  }>

/** 報告の種類ごとに許す相手。 */
const RECIPIENTS: Readonly<Record<IncidentReportChange["kind"], readonly string[]>> = {
  preliminary_report: ["regulator"],
  final_report: ["regulator"],
  gdpr_notification: ["regulator"],
  person_notice: ["affected_people"],
  other: ["regulator", "affected_people", "other"],
}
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
  /** 記録の前に読んだ事故の版。 */
  incidentRevision: number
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
  readonly id
  readonly incidentId
  readonly incidentRevision
  readonly kind
  readonly recipient
  readonly sentAt
  readonly content
  readonly note
  readonly correctsId

  private constructor(props: Props) {
    this.id = props.id
    this.incidentId = props.incidentId
    this.incidentRevision = props.incidentRevision
    this.kind = props.kind
    this.recipient = props.recipient
    this.sentAt = props.sentAt
    this.content = props.content
    this.note = props.note
    this.correctsId = props.correctsId
    Object.freeze(this)
  }

  static append(
    input: IncidentReportChange,
    context: IncidentReportContext,
  ): IncidentReportEntity | ApplicationError {
    const next = new IncidentReportChange(input)

    if (!context.decidedByHuman) {
      return new ForbiddenError("incident_human_decision_required")
    }

    if (context.status === "closed") {
      return new ConflictError("incident_closed")
    }

    const recipient = next.recipient

    if (
      !RECIPIENTS[next.kind].includes(recipient.type) ||
      (recipient.type === "other" && recipient.description === null)
    ) {
      return new ConflictError("incident_report_recipient_invalid")
    }

    const sentAt = Date.parse(next.sent_at)

    if (sentAt > context.now.getTime()) {
      return new ConflictError("incident_report_sent_in_future")
    }

    if (sentAt < Date.parse(context.discoveredAt)) {
      return new ConflictError("incident_report_sent_before_discovery")
    }

    const correction = checkIncidentCorrectionService.checkIncidentCorrection(next, context)

    if (correction) {
      return correction
    }

    return new IncidentReportEntity({
      id: next.id,
      incidentId: next.incident_id,
      incidentRevision: context.incidentRevision,
      kind: next.kind,
      recipient: next.recipient,
      sentAt: next.sent_at,
      content: next.content,
      note: next.note,
      correctsId: next.corrects_id,
    })
  }
}
