import {
  incidentReportCommandSchema,
  type IncidentReportCommand,
  type IncidentStatus,
} from "@open-base/core/compliance/incident/domain/incident-command"
import {
  checkIncidentCorrection,
  type IncidentCorrection,
  type IncidentCorrectionFailure,
} from "@open-base/core/compliance/incident/domain/policies/check-incident-correction.policy"

export type IncidentReportFailure =
  | "incident_human_decision_required"
  | "incident_closed"
  | "incident_report_recipient_invalid"
  | "incident_report_sent_in_future"
  | "incident_report_sent_before_discovery"
  | IncidentCorrectionFailure

export type IncidentReportContext = IncidentCorrection<IncidentReportCommand> &
  Readonly<{ now: Date; decidedByHuman: boolean; status: IncidentStatus; discoveredAt: string }>

/** 報告の種類ごとに許す相手。 */
const RECIPIENTS: Readonly<Record<IncidentReportCommand["kind"], readonly string[]>> = {
  preliminary_report: ["regulator"],
  final_report: ["regulator"],
  gdpr_notification: ["regulator"],
  person_notice: ["affected_people"],
  other: ["regulator", "affected_people", "other"],
}

/**
 * 報告と通知を送った記録。人が本人のセッションで記録する。速報、確報、GDPRの通知は委員会か監督機関へ、本人への
 * 通知は本人へ送ったものに限り、その他の相手には宛先の説明が要る。送った日時は発見した日時より前にも今より後にも
 * しない。追記だけで、訂正は同じ事故の同じ種類の記録を一度だけ指す新しい記録で、元の記録は残す。送るのはこの基盤
 * の外で、ここからは何も送らない。
 */
export class IncidentReportEntity {
  private constructor(readonly snapshot: Readonly<IncidentReportCommand>) {
    Object.freeze(this)
  }

  static append(
    input: IncidentReportCommand,
    context: IncidentReportContext,
  ): IncidentReportEntity | IncidentReportFailure {
    const next = Object.freeze(incidentReportCommandSchema.parse(input))
    if (!context.decidedByHuman) return "incident_human_decision_required"
    if (context.status === "closed") return "incident_closed"
    const { recipient } = next
    if (
      !RECIPIENTS[next.kind].includes(recipient.type) ||
      (recipient.type === "other" && recipient.description === null)
    )
      return "incident_report_recipient_invalid"
    const sentAt = Date.parse(next.sent_at)
    if (sentAt > context.now.getTime()) return "incident_report_sent_in_future"
    if (sentAt < Date.parse(context.discoveredAt)) return "incident_report_sent_before_discovery"
    const correction = checkIncidentCorrection(next, context)
    if (correction) return correction
    return new IncidentReportEntity(next)
  }
}
