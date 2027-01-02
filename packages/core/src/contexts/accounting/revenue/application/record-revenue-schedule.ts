import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { RevenueScheduleRepository } from "@open-base/core/accounting/revenue/infrastructure/repositories/revenue-schedule.repository"
import { RevenueScheduleChangeValue } from "@open-base/core/accounting/revenue/domain/values/revenue-schedule-change.value"
import { RevenueJournal } from "@open-base/core/accounting/revenue/domain/services/revenue-journal.service"
import { RevenueScheduleEntity } from "@open-base/core/accounting/revenue/domain/entities/revenue-schedule.entity"

type Deps = Readonly<{
  revenueScheduleRepository: RevenueScheduleRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  basis:
    | { type: "order"; id: string; line_number: number }
    | { type: "project" | "contract"; id: string }
    | null
  counterparty: { id: string; revision: number; name: string }
  currency: string
  price_basis: "exclusive" | "inclusive"
  total_minor: number
  lines: {
    month: string
    amount_minor: number
    status: "planned" | "recorded"
    recorded_on: string | null
  }[]
  change: { type: "planned" | "revised" | "recorded" | "reopened" }
  reason: string
  key: string
  today: string
  journal?: { offset: string; revenue: string } | "reopen" | null
  /** 最初の版と、相手の名前か版を替える版で、取引先の名前と版が最新か。 */
  isCounterpartyCurrent: boolean
  /** 最初の版で、元の記録が、同じ相手への売上の元にできるものか。元の記録の無い計上では真。 */
  isBasisUsable: boolean
  /** 元の記録と同じ売上を指す、ほかの記録。受注の明細なら引き受けた案件、案件なら引き受けた受注の明細。 */
  sameSales: ReadonlyArray<
    { type: "order"; id: string; line_number: number } | { type: "project"; id: string }
  >
}>

/**
 * 売上の計上の版を一つ足す。月ごとの予定を立てる、直す、計上済みにする、予定に戻す、のどれも次の版で表す。同じ冪等キーの再送は
 * 保存済みの版を返し、内容が違えば断る。元の記録は最初の版だけで確かめる。後で受注が取り消されても、それまでの売上を記録し
 * 終えられるようにするため。同じ売上を二つの計上が持たないように、計上が売上を持つようになる版で、同じ売上を指すほかの記録の計上を
 * 確かめる。
 */
export class RecordRevenueSchedule {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevenueScheduleChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      basis: props.basis,
      counterparty: props.counterparty,
      currency: props.currency,
      price_basis: props.price_basis,
      total_minor: props.total_minor,
      lines: props.lines,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.revenueScheduleRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const schedule = loaded.latest
      ? loaded.latest.change(command, props.today)
      : RevenueScheduleEntity.open(command, props.today)

    if (schedule instanceof ApplicationError) {
      return schedule
    }

    if (
      !props.isCounterpartyCurrent &&
      (!loaded.latest || !command.hasSameCounterparty(loaded.latest.version))
    ) {
      return new ConflictError("revenue_schedule_counterparty_outdated")
    }

    if (!loaded.latest) {
      if (!props.isBasisUsable) {
        return new ConflictError("revenue_schedule_basis_unavailable")
      }

      if (await this.deps.revenueScheduleRepository.isBasisTaken(schedule)) {
        return new ConflictError("revenue_schedule_basis_taken")
      }
    }

    // 売上を持ち続ける版は、同じ売上をほかの計上が持てないので、確かめ直さない。
    const sameSales = schedule.holdsRevenue && !loaded.latest?.holdsRevenue ? props.sameSales : []

    if (await this.deps.revenueScheduleRepository.isRevenueHeld(sameSales)) {
      return new ConflictError("revenue_schedule_sale_taken")
    }

    const journal = new RevenueJournal().changes(schedule, loaded.latest, props.journal ?? null)

    if (journal instanceof ApplicationError) {
      return journal
    }

    return this.deps.revenueScheduleRepository.save(schedule, props.key, sameSales, journal)
  }
}
