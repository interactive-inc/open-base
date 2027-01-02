import { z } from "zod"
import { CashAccountChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-account-change.value"

const text = z.string().trim().min(1).max(200)

/** 自社の口座の一つの版。 */
export const cashAccountInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    /** 種類と通貨は最初の版から変えない。 */
    kind: z.enum(["ordinary", "checking", "savings", "cash", "other"]),
    /** 手元の現金では null。電子マネーなどでは事業者の名前を書く。 */
    bank: z.strictObject({ name: text, branch_name: text.nullable() }).nullable(),
    /** 番号の下4桁だけ。全体は受け取らない。 */
    number_last4: z
      .string()
      .regex(/^\d{4}$/)
      .nullable(),
    currency: z.string().regex(/^[A-Z]{3}$/),
    status: z.enum(["active", "closed"]),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(CashAccountChangeValue.isConsistent, "inconsistent cash account")
