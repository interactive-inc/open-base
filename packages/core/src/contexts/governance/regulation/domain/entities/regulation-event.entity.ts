import { sameJson } from "@open-base/core/lib/utils"
import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"

type Props = Readonly<{
  id: string
  regulation_id: string
  revision: number
  kind: "notified" | "filed" | "consulted" | "reminded" | "retracted"
  occurred_on: string
  /**
   * 周知の方法。掲示か備え付け（posting）、書面の交付（delivery）、従業員が常時確かめられる機器での電子の周知
   * （electronic）。周知の記録だけが持つ。方法が法令に足りるかは判定しない。
   */
  method: "posting" | "delivery" | "electronic" | null
  target_employee_ids?: readonly string[] | undefined
  document?: RegulationChangeValue["documents"][number] | undefined
  note: string | null
  /** 知らせた更新の担当者。知らせた記録だけが持つ。 */
  employee_id: string | null
  /** 取り消した手続きの記録。取消の記録だけが持つ。 */
  retracts_id: string | null
  recorded_at: string
}>

/** 利用者が送った手続き。 */
type Command =
  | Readonly<{
      kind: "notified"
      revision: number
      occurred_on: string
      method: "posting" | "delivery" | "electronic"
      target_employee_ids?: readonly string[] | undefined
      note: string | null
    }>
  | Readonly<{
      kind: "filed" | "consulted"
      document?: RegulationChangeValue["documents"][number] | undefined
      revision: number
      occurred_on: string
      note: string | null
    }>
  | Readonly<{ kind: "reminded"; revision: number; note: string | null }>
  | Readonly<{ kind: "retracted"; event_id: string; note: string }>

/**
 * 規程の手続きの記録。確定の版の周知（notified）、届出（filed）、意見の聴取（consulted）、協定の更新の担当者に
 * 知らせたこと（reminded）、誤って記録した手続きの取消（retracted）を追記する。事実と日付だけを残し、手続きが
 * 足りるかは判定しない。
 */
export class RegulationEventEntity {
  readonly id
  readonly regulation_id
  readonly revision
  readonly kind
  readonly occurred_on
  readonly method
  readonly target_employee_ids
  readonly document
  readonly note
  readonly employee_id
  readonly retracts_id
  readonly recorded_at

  constructor(props: Props) {
    this.id = props.id
    this.regulation_id = props.regulation_id
    this.revision = props.revision
    this.kind = props.kind
    this.occurred_on = props.occurred_on
    this.method = props.method

    this.target_employee_ids =
      props.target_employee_ids && Object.freeze(props.target_employee_ids.toSorted())

    this.document = props.document && Object.freeze({ ...props.document })
    this.note = props.note
    this.employee_id = props.employee_id
    this.retracts_id = props.retracts_id
    this.recorded_at = props.recorded_at
    Object.freeze(this)
  }

  /**
   * 足せるかを確かめて手続きを記録する。周知と届出は確定の版だけに、意見の聴取は下書きの版にも記録できる。
   * 日付は今日より後にできない。知らせる記録は、最後に確定した協定の版の更新の担当者あてで、知らせてよい期間だけ
   * 足せる。取消は取り消していない周知、届出、意見の聴取だけを指せる。
   */
  static record(
    command: Command,
    context: Readonly<{
      id: string
      /** 最新の版。無ければ規程が無い。 */
      head: Readonly<{ id: string; established: Readonly<{ revision: number }> | null }> | null
      /** 指定した版。取消では取り消す記録の版。 */
      target: Readonly<{
        version: RegulationChangeValue
        isRenewalDueOn(day: string): boolean
      }> | null
      /** この規程の手続きの記録。 */
      events: readonly RegulationEventEntity[]
      today: string
      now: Date
    }>,
  ) {
    if (context.head === null) {
      return new NotFoundError("regulation_not_found")
    }

    const base = {
      id: context.id,
      regulation_id: context.head.id,
      kind: command.kind,
      method: null,
      note: command.note,
      employee_id: null,
      retracts_id: null,
      recorded_at: context.now.toISOString(),
    }

    if (command.kind === "retracted") {
      const retracted = context.events.find((event) => event.id === command.event_id)

      if (!retracted) {
        return new NotFoundError("regulation_event_not_found")
      }

      if (!retracted.isRetractable(context.events)) {
        return new ConflictError("regulation_event_not_retractable")
      }

      return new RegulationEventEntity({
        ...base,
        revision: retracted.revision,
        occurred_on: context.today,
        retracts_id: retracted.id,
      })
    }

    if (context.target === null) {
      return new NotFoundError("regulation_revision_not_found")
    }

    if (command.kind !== "consulted" && context.target.version.change.type !== "established") {
      return new ConflictError("regulation_not_established")
    }

    if (command.kind === "reminded") {
      const renewal = context.target.version.renewal

      if (
        renewal === null ||
        context.head.established?.revision !== command.revision ||
        !context.target.isRenewalDueOn(context.today)
      ) {
        return new ConflictError("regulation_renewal_unavailable")
      }

      return new RegulationEventEntity({
        ...base,
        revision: command.revision,
        occurred_on: context.today,
        employee_id: renewal.owner_employee_id,
      })
    }

    if (command.occurred_on > context.today) {
      return new ConflictError("regulation_event_in_future")
    }

    return new RegulationEventEntity({
      ...base,
      revision: command.revision,
      occurred_on: command.occurred_on,
      method: command.kind === "notified" ? command.method : null,
      document: command.kind === "notified" ? undefined : command.document,
      target_employee_ids: command.kind === "notified" ? command.target_employee_ids : undefined,
    })
  }

  /** 送られた手続きの記録か。知らせた記録と取消の日付は記録するときに決まるので比べない。 */
  records(command: Command, regulationId: string) {
    if (
      this.regulation_id !== regulationId ||
      this.kind !== command.kind ||
      this.note !== command.note
    ) {
      return false
    }

    if (command.kind === "retracted") {
      return this.retracts_id === command.event_id
    }

    if (this.revision !== command.revision) {
      return false
    }

    if (command.kind === "reminded") {
      return true
    }

    return (
      this.occurred_on === command.occurred_on &&
      (command.kind === "notified" || sameJson(this.document, command.document)) &&
      (command.kind !== "notified" ||
        (this.method === command.method &&
          JSON.stringify(this.target_employee_ids) ===
            JSON.stringify(command.target_employee_ids?.toSorted())))
    )
  }

  /** 指定した版の、取り消していない周知か。 */
  notifies(revision: number, events: readonly RegulationEventEntity[]) {
    return this.kind === "notified" && this.revision === revision && this.isStanding(events)
  }

  /** 取り消せる記録か。知らせたことと取消は、通知を送った後か理由を残した後なので取り消せない。 */
  private isRetractable(events: readonly RegulationEventEntity[]) {
    return this.kind !== "retracted" && this.kind !== "reminded" && this.isStanding(events)
  }

  private isStanding(events: readonly RegulationEventEntity[]) {
    return !events.some((other) => other.retracts_id === this.id)
  }
}
