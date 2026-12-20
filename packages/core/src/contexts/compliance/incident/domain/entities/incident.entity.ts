import {
  incidentCommandSchema,
  type IncidentCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"

export type IncidentFailure =
  | "incident_revision_conflict"
  | "incident_status_invalid"
  | "incident_discovered_in_future"
  | "incident_content_fixed"

/**
 * 事故の版。最初の版は対応中（open）で、発見した日時を今より後にしない。発見した日時と発見者は最初の版から変えず、
 * 報告の期限が発見した日時から動かないようにする。対応中と終了は行き来でき、終了した事故は再開してから書き足す。
 */
export class IncidentEntity {
  private constructor(readonly snapshot: Readonly<IncidentCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: IncidentCommand | null,
    input: IncidentCommand,
    now: Date,
  ): IncidentEntity | IncidentFailure {
    const next = Object.freeze(incidentCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "incident_revision_conflict"
    if (!previous) {
      if (next.status !== "open") return "incident_status_invalid"
      if (Date.parse(next.discovered_at) > now.getTime()) return "incident_discovered_in_future"
      return new IncidentEntity(next)
    }
    if (
      previous.id !== next.id ||
      previous.discovered_at !== next.discovered_at ||
      JSON.stringify(previous.discoverer) !== JSON.stringify(next.discoverer)
    )
      return "incident_content_fixed"
    return new IncidentEntity(next)
  }
}
