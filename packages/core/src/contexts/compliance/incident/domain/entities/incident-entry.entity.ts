import {
  incidentEntryCommandSchema,
  type IncidentEntryCommand,
  type IncidentStatus,
} from "@open-base/core/compliance/incident/domain/incident-command"
import {
  checkIncidentCorrection,
  type IncidentCorrection,
  type IncidentCorrectionFailure,
} from "@open-base/core/compliance/incident/domain/policies/check-incident-correction.policy"

export type IncidentEntryFailure =
  | "incident_closed"
  | "incident_entry_in_future"
  | IncidentCorrectionFailure

export type IncidentEntryContext = IncidentCorrection<IncidentEntryCommand> &
  Readonly<{ status: IncidentStatus; now: Date }>

/**
 * 調査、封じ込め、復旧、再発防止の経過の一件。追記だけで版を足さない。終了した事故には追記せず、行った日時を今より
 * 後にしない。訂正は同じ事故の同じ種類の記録を一度だけ指す新しい記録で、元の記録は残す。
 */
export class IncidentEntryEntity {
  private constructor(readonly snapshot: Readonly<IncidentEntryCommand>) {
    Object.freeze(this)
  }

  static append(
    input: IncidentEntryCommand,
    context: IncidentEntryContext,
  ): IncidentEntryEntity | IncidentEntryFailure {
    const next = Object.freeze(incidentEntryCommandSchema.parse(input))
    if (context.status === "closed") return "incident_closed"
    if (Date.parse(next.occurred_at) > context.now.getTime()) return "incident_entry_in_future"
    const correction = checkIncidentCorrection(next, context)
    if (correction) return correction
    return new IncidentEntryEntity(next)
  }
}
