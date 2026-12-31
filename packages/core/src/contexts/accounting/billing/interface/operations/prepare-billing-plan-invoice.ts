import type { BillingInvoice } from "@open-base/core/accounting/billing/domain/values/billing-invoice.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError } from "@open-base/core/lib/errors"
import { BillingPlanRepository } from "@open-base/core/accounting/billing/infrastructure/repositories/billing-plan.repository"

type Props = Readonly<{
  key: string
  planId: string
  invoice: BillingInvoice
}>

/** 予定は下書きで照合し、交付と取消では、請求書の保存と同じバッチに並べる文を返す。 */
export class PrepareBillingPlanInvoice {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const plans = new BillingPlanRepository(this.c)
    const loaded = await plans.load(props.planId, props.key)

    if (!loaded.latest) {
      return new ConflictError("billing_plan_unavailable")
    }

    if (props.invoice.status !== "draft" && loaded.replay) {
      return new ConflictError("idempotency_key_reused")
    }

    const change = loaded.latest.afterInvoice(props.invoice, this.c.var.revisions.today)

    if (change instanceof Error) {
      return change
    }

    return change ? plans.prepare(change, props.key) : []
  }
}
