import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import type { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import { CheckIncidentCorrectionService } from "@open-base/core/compliance/incident/domain/services/check-incident-correction.service"

const checkIncidentCorrectionService = new CheckIncidentCorrectionService()

type IncidentEntryContext = Readonly<{
  status: IncidentEntity["status"]
  now: Date
  /** 訂正する記録。訂正でなければ null、見つからなければ undefined。 */
  corrected: IncidentEntryEntity | null | undefined
  /** 訂正する記録を、すでに別の記録が訂正しているか。 */
  alreadyCorrected: boolean
}>
type IncidentEntryEvidence = { type: "audit_event" | "observability"; id: string }[]

type Props = Readonly<{
  id: string
  incidentId: string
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
  readonly kind
  readonly occurredAt
  readonly body
  readonly evidence
  readonly correctsId

  private constructor(props: Props) {
    this.id = props.id
    this.incidentId = props.incidentId
    this.kind = props.kind
    this.occurredAt = props.occurredAt
    this.body = props.body
    this.evidence = props.evidence
    this.correctsId = props.correctsId
    Object.freeze(this)
  }

  static append(
    command: IncidentEntryChange,
    context: IncidentEntryContext,
  ): IncidentEntryEntity | ApplicationError {
    if (context.status === "closed") {
      return new ConflictError("incident_closed")
    }

    if (Date.parse(command.occurred_at) > context.now.getTime()) {
      return new ConflictError("incident_entry_in_future")
    }

    const entry = IncidentEntryEntity.from(command)
    const correction = checkIncidentCorrectionService.checkIncidentCorrection(entry, context)

    if (correction) {
      return correction
    }

    return entry
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときにも使う。 */
  static from(command: IncidentEntryChange) {
    return new IncidentEntryEntity({
      id: command.id,
      incidentId: command.incident_id,
      kind: command.kind,
      occurredAt: command.occurred_at,
      body: command.body,
      evidence: command.evidence,
      correctsId: command.corrects_id,
    })
  }

  /** 同じ冪等キーで送られた内容が、この記録と同じか。 */
  isSameAs(command: IncidentEntryChange) {
    return sameJson(this, IncidentEntryEntity.from(command))
  }
}
