import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { IncidentDirectoryAdapter } from "@open-base/core/compliance/incident/infrastructure/adapters/incident-directory.adapter"
import type { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { IncidentEntity } from "@open-base/core/compliance/incident/domain/entities/incident.entity"
import { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"

type Deps = Readonly<{
  directoryAdapter: IncidentDirectoryAdapter
  incidentsRepository: IncidentRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  title: string
  summary: string
  kind: "other" | "damage" | "loss" | "leak" | "unauthorized_access" | "mis_sending"
  discovered_at: string
  discoverer: { type: "principal"; principal_id: string } | { type: "text"; description: string }
  assignee_employee_id: string | null
  affected_records: { owner: string; id: string; revision: number }[]
  affected_people: { estimate: number; basis: string } | null
  categories: {
    special_care: boolean
    financial_damage: boolean
    unlawful_purpose: boolean
    over_thousand: boolean
  }
  status: "closed" | "open"
  reason: string
  key: string
  now: Date
  today: string
}>

/**
 * 事故の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。最初の版で発見者の主体を、
 * 担当者を替える版で担当者の在籍を確かめる。版の競合は保存の側で後の方を取り消す。
 */
export class RecordIncident {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new IncidentChange(omitKeys(props, ["key", "now", "today"]))
    const loaded = await this.deps.incidentsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const previous = loaded.state?.incident ?? null

    const incident = previous
      ? previous.change(command)
      : IncidentEntity.open(command, { now: props.now })

    if (incident instanceof ApplicationError) {
      return incident
    }

    if (!previous && props.discoverer.type === "principal") {
      const exists = await this.deps.directoryAdapter.principalExists(props.discoverer.principal_id)

      if (exists instanceof Error) {
        return new UnavailableError("principal_directory_unavailable", undefined, { cause: exists })
      }

      if (!exists) {
        return new NotFoundError("incident_discoverer_not_found")
      }
    }

    if (
      props.assignee_employee_id !== null &&
      props.assignee_employee_id !== previous?.assigneeEmployeeId
    ) {
      const account = await this.deps.directoryAdapter.recipientOf(
        props.assignee_employee_id,
        props.today,
      )

      if (account instanceof Error) {
        return new UnavailableError("employee_directory_unavailable", undefined, { cause: account })
      }

      if (account === null) {
        return new NotFoundError("incident_assignee_not_found")
      }
    }

    return this.deps.incidentsRepository.save(incident, props.key)
  }
}
