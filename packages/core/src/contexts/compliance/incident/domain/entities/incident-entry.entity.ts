import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import {
  CheckIncidentCorrectionService,
  type IncidentCorrection,
} from "@open-base/core/compliance/incident/domain/services/check-incident-correction.service"

const checkIncidentCorrectionService = new CheckIncidentCorrectionService()

type IncidentEntryContext = IncidentCorrection<IncidentEntryChange> &
  Readonly<{ status: IncidentChange["status"]; incidentRevision: number; now: Date }>
type IncidentEntryEvidence = { type: "audit_event" | "observability"; id: string }[]

type Props = Readonly<{
  id: string
  incidentId: string
  /** 記録の前に読んだ事故の版。 */
  incidentRevision: number
  kind: "investigation" | "containment" | "recovery" | "prevention"
  occurredAt: string
  body: string
  evidence: IncidentEntryEvidence
  correctsId: string | null
}>

/**
 * 調査、封じ込め、復旧、再発防止の経過の一件。追記だけで版を足さない。終了した事故には追記せず、行った日時を今より
 * 後にしない。訂正は同じ事故の同じ種類の記録を一度だけ指す新しい記録で、元の記録は残す。
 */
export class IncidentEntryEntity {
  readonly id
  readonly incidentId
  readonly incidentRevision
  readonly kind
  readonly occurredAt
  readonly body
  readonly evidence
  readonly correctsId

  private constructor(props: Props) {
    this.id = props.id
    this.incidentId = props.incidentId
    this.incidentRevision = props.incidentRevision
    this.kind = props.kind
    this.occurredAt = props.occurredAt
    this.body = props.body
    this.evidence = props.evidence
    this.correctsId = props.correctsId
    Object.freeze(this)
  }

  static append(
    input: IncidentEntryChange,
    context: IncidentEntryContext,
  ): IncidentEntryEntity | ApplicationError {
    const next = new IncidentEntryChange(input)

    if (context.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (Date.parse(next.occurred_at) > context.now.getTime()) {
      return new ConflictError("incident_entry_in_future")
    }

    const correction = checkIncidentCorrectionService.checkIncidentCorrection(next, context)

    if (correction) {
      return correction
    }

    return new IncidentEntryEntity({
      id: next.id,
      incidentId: next.incident_id,
      incidentRevision: context.incidentRevision,
      kind: next.kind,
      occurredAt: next.occurred_at,
      body: next.body,
      evidence: next.evidence,
      correctsId: next.corrects_id,
    })
  }
}
