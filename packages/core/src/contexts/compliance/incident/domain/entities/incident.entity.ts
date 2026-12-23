import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"

type IncidentCategories = {
  special_care: boolean
  financial_damage: boolean
  unlawful_purpose: boolean
  over_thousand: boolean
}

type Props = Readonly<{
  id: string
  baseRevision: number
  title: string
  summary: string
  kind: "other" | "leak" | "loss" | "damage" | "unauthorized_access" | "mis_sending"
  discoveredAt: string
  discoverer: { type: "principal"; principal_id: string } | { type: "text"; description: string }
  assigneeEmployeeId: string | null
  affectedRecords: { owner: string; id: string; revision: number }[]
  affectedPeople: { estimate: number; basis: string } | null
  categories: IncidentCategories
  status: "open" | "closed"
  reason: string
}>

/**
 * 事故の版。最初の版は対応中（open）で、発見した日時を今より後にしない。発見した日時と発見者は最初の版から変えず、
 * 報告の期限が発見した日時から動かないようにする。対応中と終了は行き来でき、終了した事故は再開してから書き足す。
 */
export class IncidentEntity {
  readonly id
  readonly baseRevision
  readonly title
  readonly summary
  readonly kind
  readonly discoveredAt
  readonly discoverer
  readonly assigneeEmployeeId
  readonly affectedRecords
  readonly affectedPeople
  readonly categories
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.title = props.title
    this.summary = props.summary
    this.kind = props.kind
    this.discoveredAt = props.discoveredAt
    this.discoverer = props.discoverer
    this.assigneeEmployeeId = props.assigneeEmployeeId
    this.affectedRecords = props.affectedRecords
    this.affectedPeople = props.affectedPeople
    this.categories = props.categories
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  get revision() {
    return this.baseRevision + 1
  }

  /** 最初の版。対応中で、発見した日時を今より後にしない。 */
  static open(
    command: IncidentChange,
    context: Readonly<{ now: Date }>,
  ): IncidentEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("incident_revision_conflict")
    }

    if (command.status !== "open") {
      return new ConflictError("incident_status_invalid")
    }

    if (Date.parse(command.discovered_at) > context.now.getTime()) {
      return new ConflictError("incident_discovered_in_future")
    }

    return IncidentEntity.from(command)
  }

  change(command: IncidentChange): IncidentEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("incident_revision_conflict")
    }

    const next = IncidentEntity.from(command)

    if (
      next.id !== this.id ||
      next.discoveredAt !== this.discoveredAt ||
      !sameJson(next.discoverer, this.discoverer)
    ) {
      return new ConflictError("incident_content_fixed")
    }

    return next
  }

  /** 送られた内容のとおりの版。保存した版を読み戻すときにも使う。 */
  static from(command: IncidentChange) {
    return new IncidentEntity({
      id: command.id,
      baseRevision: command.expected_revision,
      title: command.title,
      summary: command.summary,
      kind: command.kind,
      discoveredAt: command.discovered_at,
      discoverer: command.discoverer,
      assigneeEmployeeId: command.assignee_employee_id,
      affectedRecords: command.affected_records,
      affectedPeople: command.affected_people,
      categories: command.categories,
      status: command.status,
      reason: command.reason,
    })
  }

  /** 同じ冪等キーで送られた内容が、この版と同じか。 */
  isSameAs(command: IncidentChange) {
    return sameJson(this, IncidentEntity.from(command))
  }
}
