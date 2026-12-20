import {
  planRegulationEvent,
  regulationEventCommandSchema,
  type RegulationEvent,
  type RegulationEventCommand,
} from "@open-base/core/governance/regulation/domain/regulation-event"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import type { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"

type Context = Readonly<{
  regulations: Pick<RegulationRepository, "find">
  events: Pick<RegulationEventRepository, "list" | "replay" | "save">
}>

/** 合成側がCompanyの名簿とSystemの通知から用意する。 */
export type RegulationEventPreparation = Readonly<{
  /** 会社の暦日の今日。 */
  today: string
  /** 更新の担当者のアカウント。今日在籍しアカウントと結び付いた人だけを返し、そうでなければ null。 */
  renewalRecipient: (employeeId: string) => Promise<string | null>
  /** 更新の担当者に知らせる通知の文。記録と同じバッチに並べる。 */
  notifyRenewal: (
    input: Readonly<{ regulationId: string; eventId: string; title: string; accountId: string }>,
  ) => readonly D1PreparedStatement[]
}>

/** 保存した記録が、送られた手続きと同じか。知らせた記録と取消の日付は保存の側が決めるので比べない。 */
function sameEvent(event: RegulationEvent, command: RegulationEventCommand, regulationId: string) {
  if (event.regulation_id !== regulationId || event.kind !== command.kind) return false
  if (event.note !== command.note) return false
  if (command.kind === "retracted") return event.retracts_id === command.event_id
  if (event.revision !== command.revision) return false
  if (command.kind === "reminded") return true
  if (event.occurred_on !== command.occurred_on) return false
  return command.kind !== "notified" || event.method === command.method
}

/**
 * 規程の手続きを一つ記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が違えば拒否する。更新の担当者に
 * 知らせる記録は、担当者が今日在籍しアカウントを持つときだけ、Systemの通知と同じバッチで足す。読んだ後に規程の版が
 * 増えれば保存を取り消す。
 */
export async function recordRegulationEvent(
  c: Context,
  regulationId: string,
  input: RegulationEventCommand,
  key: string,
  preparation: RegulationEventPreparation,
) {
  const command = regulationEventCommandSchema.parse(input)
  const replayed = async () => {
    const replay = await c.events.replay(key)
    if (!replay) return null
    return sameEvent(replay, command, regulationId) ? replay : ("idempotency_key_reused" as const)
  }
  const prior = await replayed()
  if (prior) return prior
  const events = await c.events.list(regulationId)
  const revision =
    command.kind === "retracted"
      ? (events.find((event) => event.id === command.event_id)?.revision ?? null)
      : command.revision
  const { head, target } = await c.regulations.find(regulationId, revision)
  const planned = planRegulationEvent(crypto.randomUUID(), command, {
    head,
    target,
    events,
    today: preparation.today,
  })
  if (typeof planned === "string") return planned
  const effects: D1PreparedStatement[] = []
  if (planned.kind === "reminded" && planned.employee_id !== null && target !== null) {
    const accountId = await preparation.renewalRecipient(planned.employee_id)
    if (accountId === null) return "regulation_renewal_owner_unavailable"
    effects.push(
      ...preparation.notifyRenewal({
        regulationId,
        eventId: planned.id,
        title: target.title,
        accountId,
      }),
    )
  }
  const saved = await c.events.save(planned, (head?.expected_revision ?? 0) + 1, key, effects)
  if (saved === "regulation_changed") return (await replayed()) ?? saved
  return saved
}
