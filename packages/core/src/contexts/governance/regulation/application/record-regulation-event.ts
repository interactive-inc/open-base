import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { RegulationRenewalAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-renewal.adapter"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"
import type { RegulationEventRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation-event.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { sameEvent } from "@open-base/core/governance/regulation/lib/events/utils"
import { regulationEventRules } from "@open-base/core/governance/regulation/lib/regulation-event-rules"

type Deps = Readonly<{
  today: string
  now: Date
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
        note: string | null
      }
    | { kind: "filed"; revision: number; occurred_on: string; note: string | null }
    | { kind: "consulted"; revision: number; occurred_on: string; note: string | null }
    | { kind: "reminded"; revision: number; note: string | null }
    | { kind: "retracted"; event_id: string; note: string }
  ) & {
    regulationId: string
    key: string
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
    const replayed = async () => {
      const replay = await this.deps.eventsRepository.replay(props.key)

      if (!replay) {
        return null
      }

      return sameEvent(replay, omitKeys(props, ["regulationId", "key"]), props.regulationId)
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
        ? (events.find((event) => event.id === props.event_id)?.revision ?? null)
        : props.revision

    const loaded = await this.deps.regulationsRepository.find(props.regulationId, revision)
    const head = loaded.head
    const target = loaded.target

    const planned = regulationEventRules.planRegulationEvent(
      this.c.var.uuid(),
      omitKeys(props, ["regulationId", "key"]),
      {
        head,
        target,
        events,
        today: this.deps.today,
      },
    )

    if (planned instanceof ApplicationError) {
      return planned
    }

    const effects: WriteEffect[] = []

    if (planned.kind === "reminded" && planned.employee_id !== null && target !== null) {
      const accountId = await this.deps.renewalAdapter.recipient(
        planned.employee_id,
        this.deps.today,
      )

      if (accountId instanceof Error) {
        return new UnavailableError("employee_directory_unavailable", undefined, {
          cause: accountId,
        })
      }

      if (accountId === null) {
        return new ConflictError("regulation_renewal_owner_unavailable")
      }

      const statements = this.deps.renewalAdapter.notify({
        now: this.deps.now,
        regulationId: props.regulationId,
        eventId: planned.id,
        title: target.title,
        accountId,
      })

      if (statements instanceof Error) {
        return new UnavailableError("regulation_notification_unavailable", undefined, {
          cause: statements,
        })
      }

      effects.push(...statements)
    }

    const saved = await this.deps.eventsRepository.save(
      planned,
      (head?.expected_revision ?? 0) + 1,
      props.key,
      effects,
    )

    if (saved instanceof ApplicationError && saved.code === "regulation_changed") {
      return (await replayed()) ?? saved
    }

    return saved
  }
}
