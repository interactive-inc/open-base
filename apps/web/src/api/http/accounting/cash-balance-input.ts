import { z } from "zod"
import { CashBalanceChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-balance-change.value"
import { sourceVerificationSchema } from "@open-base/core/lib/validation/source-verification.schema"

/** 確かめた残高の一つの版。 */
export const cashBalanceInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 口座と日は最初の版から変えない。残高は、その日の終わりの額。 */
    account_id: z.uuid().lowercase(),
    balance_on: z.iso.date(),
    /** 通貨の最小の単位の整数。借越は負の額にする。 */
    amount_minor: z.number().int().min(-1_000_000_000_000_000).max(1_000_000_000_000_000),
    /** 何で、いつ確かめたか。残高の日より前にはできない。 */
    verification: sourceVerificationSchema,
    status: z.enum(["recorded", "voided"]),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(CashBalanceChangeValue.isConsistent, "inconsistent cash balance")
