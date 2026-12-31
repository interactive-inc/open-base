import { z } from "zod"
import { BillingPlanChangeValue } from "@open-base/core/accounting/billing/domain/values/billing-plan-change.value"

const id = z.uuid().lowercase()
const text = z.string().trim().min(1).max(200)
/** 通貨の最小の単位の額。 */
const minor = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)

/** 請求の予定の一つの版。元の記録、日、請求書の番号は、無ければ null で渡す。 */
export const billingPlanInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    /** 元の受注、案件、契約。最初の版から変えない。 */
    basis: z.strictObject({ type: z.enum(["order", "project", "contract"]), id }).nullable(),
    counterparty: z.strictObject({
      id,
      revision: z.number().int().min(1).max(2147483647),
      name: text,
    }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** 額が税抜（exclusive）か税込（inclusive）か。 */
    price_basis: z.enum(["exclusive", "inclusive"]),
    /** 請求する総額。取り消していない回の合計は、これを超えない。 */
    total_minor: minor,
    lines: z.array(
      z.strictObject({
        /** 回の番号。一度付けた番号は変えず、外さない。 */
        number: z.number().int().min(1),
        /** 請求する日。決まっていなければ null。 */
        billing_on: z.iso.date().nullable(),
        /** 支払の期日。決まっていなければ null。 */
        due_on: z.iso.date().nullable(),
        amount_minor: minor,
        status: z.enum(["planned", "billed", "cancelled"]),
        /** 請求した日。請求済みの回だけに付ける。 */
        billed_on: z.iso.date().nullable(),
        /** 請求書の番号。請求済みの回だけに付ける。 */
        reference: text.nullable(),
        /** 交付と一緒に記録した回だけが持つ。手動では変更しない。 */
        invoice_id: id.optional(),
      }),
    ),
    /** 予定を立てた、直した、請求した、請求前に戻した、のどれか。 */
    change: z.strictObject({ type: z.enum(["planned", "revised", "billed", "reopened"]) }),
    /** この版を足した理由。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(BillingPlanChangeValue.isConsistent, "inconsistent billing plan")
