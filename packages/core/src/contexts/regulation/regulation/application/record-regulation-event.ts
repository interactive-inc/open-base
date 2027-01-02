import type { RegulationChangeValue } from "@open-base/core/regulation/regulation/domain/values/regulation-change.value"
import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RegulationRenewalAdapter } from "@open-base/core/regulation/regulation/infrastructure/adapters/regulation-renewal.adapter"
import type { RegulationRepository } from "@open-base/core/regulation/regulation/infrastructure/repositories/regulation.repository"
import type { RegulationEventRepository } from "@open-base/core/regulation/regulation/infrastructure/repositories/regulation-event.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RegulationEventEntity } from "@open-base/core/regulation/regulation/domain/entities/regulation-event.entity"

type Deps = Readonly<{
  renewalAdapter: RegulationRenewalAdapter
  regulationsRepository: RegulationRepository
  eventsRepository: RegulationEventRepository
}>

type Props = Readonly<
  (
    | {
        kind: "notified"
        revision: number
        occurred_on: string
        method: "delivery" | "electronic" | "posting"
        target_employee_ids?: string[] | undefined
        note: string | null
      }
    | {
        kind: "filed"
        document?: RegulationChangeValue["documents"][number] | undefined
        revision: number
        occurred_on: string
        note: string | null
      }
    | {
        kind: "consulted"
        document?: RegulationChangeValue["documents"][number] | undefined
        revision: number
        occurred_on: string
        note: string | null
      }
    | { kind: "reminded"; revision: number; note: string | null }
    | { kind: "retracted"; event_id: string; note: string }
  ) & {
    regulationId: string
    key: string
    today: string
    now: Date
  }
>

/**
 * 規程の手続きを一つ記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が違えば拒否する。更新の担当者に
 * 知らせる記録は、担当者が今日在籍しアカウントを持つときだけ、Systemの通知と同じバッチで足す。読んだ後に規程の版が
 * 増えれば保存を取り消す。
 */
export class RecordRegulationEvent {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["regulationId", "key", "today", "now"])

    const replayed = async () => {
      const replay = await this.deps.eventsRepository.replay(props.key)

      if (!replay) {
        return null
      }

      return replay.records(command, props.regulationId)
        ? replay
        : new ConflictError("idempotency_key_reused")
    }

    const prior = await replayed()

    if (prior) {
      return prior
    }

    const events = await this.deps.eventsRepository.list(props.regulationId)

    const revision =
      props.kind === "retracted"
        ? (events.find((other) => other.id === props.event_id)?.revision ?? null)
        : props.revision

    const loaded = await this.deps.regulationsRepository.find(props.regulationId, revision)

    const event = RegulationEventEntity.record(command, {
      id: this.c.var.uuid(),
      head: loaded.head,
      target: loaded.target,
      events,
      today: props.today,
      now: props.now,
    })

    if (event instanceof ApplicationError) {
      return event
    }

    if (
      event.target_employee_ids &&
      !(await this.deps.renewalAdapter.allActiveOn(event.target_employee_ids, event.occurred_on))
    ) {
      return new ConflictError("regulation_notice_recipient_unavailable")
    }

    let reminder: Readonly<{ title: string; accountId: string }> | null = null

    if (event.kind === "reminded" && event.employee_id !== null && loaded.target !== null) {
      const accountId = await this.deps.renewalAdapter.recipient(event.employee_id, props.today)

      if (accountId instanceof Error) {
        return new UnavailableError("employee_directory_unavailable", undefined, {
          cause: accountId,
        })
      }

      if (accountId === null) {
        return new ConflictError("regulation_renewal_owner_unavailable")
      }

      reminder = { title: loaded.target.version.title, accountId }
    }

    const saved = await this.deps.eventsRepository.save(
      event,
      loaded.head?.revision ?? 1,
      props.key,
      reminder,
    )

    if (saved instanceof ApplicationError && saved.code === "regulation_changed") {
      return (await replayed()) ?? saved
    }

    return saved
  }
}
