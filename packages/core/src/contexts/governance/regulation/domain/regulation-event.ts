import { z } from "zod"
import { isAgreementKind } from "@open-base/core/governance/regulation/domain/regulation-command"
import type { RegulationSnapshot } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const revision = z.number().int().min(1).max(2147483647)
const note = z.string().trim().min(1).max(1000)

/**
 * 周知の方法。掲示か備え付け（posting）、書面の交付（delivery）、従業員が常時確かめられる機器での電子の周知
 * （electronic）。方法が法令に足りるかは判定しない。
 */
export const REGULATION_NOTICE_METHODS = ["posting", "delivery", "electronic"] as const

/**
 * 規程の手続きの記録。確定の版の周知（notified）、届出（filed）、意見の聴取（consulted）、協定の更新の担当者に
 * 知らせたこと（reminded）、誤って記録した手続きの取消（retracted）を追記する。事実と日付だけを残し、手続きが
 * 足りるかは判定しない。
 */
export const regulationEventCommandSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("notified"),
    revision,
    occurred_on: date,
    method: z.enum(REGULATION_NOTICE_METHODS),
    note: note.nullable(),
  }),
  z.strictObject({ kind: z.literal("filed"), revision, occurred_on: date, note: note.nullable() }),
  z.strictObject({
    kind: z.literal("consulted"),
    revision,
    occurred_on: date,
    note: note.nullable(),
  }),
  z.strictObject({ kind: z.literal("reminded"), revision, note: note.nullable() }),
  /** 取消には理由を必須にする。 */
  z.strictObject({ kind: z.literal("retracted"), event_id: z.uuid().lowercase(), note }),
])
export type RegulationEventCommand = z.infer<typeof regulationEventCommandSchema>
export type RegulationEventKind = RegulationEventCommand["kind"]

/** 保存した手続きの記録。 */
export type RegulationEvent = Readonly<{
  id: string
  regulation_id: string
  revision: number
  kind: RegulationEventKind
  occurred_on: string
  method: (typeof REGULATION_NOTICE_METHODS)[number] | null
  note: string | null
  /** 知らせた更新の担当者。知らせた記録だけが持つ。 */
  employee_id: string | null
  /** 取り消した手続きの記録。取消の記録だけが持つ。 */
  retracts_id: string | null
  recorded_at: string
}>

/** 足す手続きの記録。識別子と記録した時刻は保存の側が付ける。 */
export type PlannedRegulationEvent = Omit<RegulationEvent, "recorded_at">

export type RegulationEventFailure =
  | "regulation_not_found"
  | "regulation_revision_not_found"
  | "regulation_not_established"
  | "regulation_event_in_future"
  | "regulation_renewal_unavailable"
  | "regulation_event_not_found"
  | "regulation_event_not_retractable"

export type RegulationEventFacts = Readonly<{
  /** 最新の版。無ければ規程が無い。 */
  head: RegulationSnapshot | null
  /** 指定した版。取消では取り消す記録の版。 */
  target: RegulationSnapshot | null
  /** この規程の手続きの記録。 */
  events: readonly RegulationEvent[]
  today: string
}>

/** 日付に日数を足す。日付の文字列は暦日で、時刻を持たない。 */
export function addDays(day: string, days: number) {
  const value = new Date(`${day}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

/** 取り消していない記録か。 */
export const isStandingEvent = (event: RegulationEvent, events: readonly RegulationEvent[]) =>
  !events.some((other) => other.retracts_id === event.id)

/**
 * 手続きの記録を足せるかを確かめ、足す記録を作る。周知と届出は確定の版だけに、意見の聴取は下書きの版にも記録できる。
 * 日付は今日より後にできない。知らせる記録は、最後に確定した協定の版の更新の担当者あてで、有効期間の終わりの
 * `notice_days` 日前から終わりの日までだけ足せる。取消は取り消していない周知、届出、意見の聴取だけを指せる。
 */
export function planRegulationEvent(
  id: string,
  command: RegulationEventCommand,
  facts: RegulationEventFacts,
): PlannedRegulationEvent | RegulationEventFailure {
  const { head, target, events, today } = facts
  if (head === null) return "regulation_not_found"
  if (command.kind === "retracted") {
    const retracted = events.find((event) => event.id === command.event_id)
    if (!retracted) return "regulation_event_not_found"
    if (
      retracted.kind === "retracted" ||
      retracted.kind === "reminded" ||
      !isStandingEvent(retracted, events)
    )
      return "regulation_event_not_retractable"
    return {
      id,
      regulation_id: head.id,
      revision: retracted.revision,
      kind: "retracted",
      occurred_on: today,
      method: null,
      note: command.note,
      employee_id: null,
      retracts_id: retracted.id,
    }
  }
  if (target === null) return "regulation_revision_not_found"
  const base = {
    id,
    regulation_id: head.id,
    revision: command.revision,
    method: null,
    note: command.note,
    employee_id: null,
    retracts_id: null,
  }
  if (command.kind === "consulted") {
    if (command.occurred_on > today) return "regulation_event_in_future"
    return { ...base, kind: "consulted", occurred_on: command.occurred_on }
  }
  if (target.status !== "established") return "regulation_not_established"
  if (command.kind === "reminded") {
    const renewal = target.renewal
    if (
      !isAgreementKind(target.kind) ||
      renewal === null ||
      target.effective_until === null ||
      head.established?.revision !== command.revision ||
      today > target.effective_until ||
      today < addDays(target.effective_until, -renewal.notice_days)
    )
      return "regulation_renewal_unavailable"
    return {
      ...base,
      kind: "reminded",
      occurred_on: today,
      employee_id: renewal.owner_employee_id,
    }
  }
  if (command.occurred_on > today) return "regulation_event_in_future"
  if (command.kind === "notified")
    return { ...base, kind: "notified", occurred_on: command.occurred_on, method: command.method }
  return { ...base, kind: "filed", occurred_on: command.occurred_on }
}
