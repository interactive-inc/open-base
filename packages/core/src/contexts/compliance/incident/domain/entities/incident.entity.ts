import { ConflictError, type ApplicationError } from "@open-base/core/lib/errors"
import { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"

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

  static change(
    previous: IncidentChange | null,
    input: IncidentChange,
    now: Date,
  ): IncidentEntity | ApplicationError {
    const next = new IncidentChange(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("incident_revision_conflict")
    }

    if (!previous) {
      if (next.status !== "open") {
        return new ConflictError("incident_status_invalid")
      }

      if (Date.parse(next.discovered_at) > now.getTime()) {
        return new ConflictError("incident_discovered_in_future")
      }

      return new IncidentEntity({
        id: next.id,
        baseRevision: next.expected_revision,
        title: next.title,
        summary: next.summary,
        kind: next.kind,
        discoveredAt: next.discovered_at,
        discoverer: next.discoverer,
        assigneeEmployeeId: next.assignee_employee_id,
        affectedRecords: next.affected_records,
        affectedPeople: next.affected_people,
        categories: next.categories,
        status: next.status,
        reason: next.reason,
      })
    }

    if (
      previous.id !== next.id ||
      previous.discovered_at !== next.discovered_at ||
      JSON.stringify(previous.discoverer) !== JSON.stringify(next.discoverer)
    ) {
      return new ConflictError("incident_content_fixed")
    }

    return new IncidentEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      title: next.title,
      summary: next.summary,
      kind: next.kind,
      discoveredAt: next.discovered_at,
      discoverer: next.discoverer,
      assigneeEmployeeId: next.assignee_employee_id,
      affectedRecords: next.affected_records,
      affectedPeople: next.affected_people,
      categories: next.categories,
      status: next.status,
      reason: next.reason,
    })
  }
}
