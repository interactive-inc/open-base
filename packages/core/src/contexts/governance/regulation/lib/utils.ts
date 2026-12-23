import type {
  RegulationEvent,
  RegulationEventCommand,
} from "@open-base/core/governance/regulation/lib/regulation-event-rules"

/** 保存した記録が、送られた手続きと同じか。知らせた記録と取消の日付は保存の側が決めるので比べない。 */
export function sameEvent(
  event: RegulationEvent,
  command: RegulationEventCommand,
  regulationId: string,
) {
  if (event.regulation_id !== regulationId || event.kind !== command.kind) {
    return false
  }
  if (event.note !== command.note) {
    return false
  }
  if (command.kind === "retracted") {
    return event.retracts_id === command.event_id
  }
  if (event.revision !== command.revision) {
    return false
  }
  if (command.kind === "reminded") {
    return true
  }
  if (event.occurred_on !== command.occurred_on) {
    return false
  }
  return command.kind !== "notified" || event.method === command.method
}
