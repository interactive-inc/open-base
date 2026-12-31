import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { BillingPlanRepository } from "@open-base/core/accounting/billing/infrastructure/repositories/billing-plan.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"
import { BillingPlanEntity } from "@open-base/core/accounting/billing/domain/entities/billing-plan.entity"

type Deps = Readonly<{
  billingPlanRepository: BillingPlanRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  basis: { type: "order" | "project" | "contract"; id: string } | null
  counterparty: { id: string; revision: number; name: string }
  currency: string
  price_basis: "exclusive" | "inclusive"
  total_minor: number
  lines: {
    number: number
    billing_on: string | null
    due_on: string | null
    amount_minor: number
    status: "planned" | "billed" | "cancelled"
    billed_on: string | null
    reference: string | null
    invoice_id?: string | undefined
  }[]
  change: { type: "planned" | "revised" | "billed" | "reopened" }
  reason: string
  key: string
  today: string
  /** 最初の版と、相手の名前か版を替える版で、取引先の名前と版が最新か。 */
  isCounterpartyCurrent: boolean
  /** 最初の版で、元の記録が、同じ相手に請求できるものか。元の記録の無い予定では真。 */
  isBasisUsable: boolean
}>

/**
 * 請求の予定の版を一つ足す。予定を立てる、直す、請求済みにする、請求前に戻す、のどれも次の版で表す。同じ冪等キーの再送は保存済みの
 * 版を返し、内容が違えば断る。元の記録は最初の版だけで確かめる。後で受注が取り消されても、それまでの請求を記録し終えられるように
 * するため。同じ元の記録の予定は一つだけにする。二つあると、同じ取引を二度請求してしまうため。
 */
export class RecordBillingPlan {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new BillingPlanChangeValue({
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

    const loaded = await this.deps.billingPlanRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const plan = loaded.latest
      ? loaded.latest.change(command, props.today)
      : BillingPlanEntity.open(command, props.today)

    if (plan instanceof ApplicationError) {
      return plan
    }

    if (
      !props.isCounterpartyCurrent &&
      (!loaded.latest || !command.hasSameCounterparty(loaded.latest.version))
    ) {
      return new ConflictError("billing_plan_counterparty_outdated")
    }

    if (!loaded.latest && !props.isBasisUsable) {
      return new ConflictError("billing_plan_basis_unavailable")
    }

    if (!loaded.latest && (await this.deps.billingPlanRepository.isBasisTaken(command))) {
      return new ConflictError("billing_plan_basis_taken")
    }

    return this.deps.billingPlanRepository.save(plan, props.key)
  }
}
