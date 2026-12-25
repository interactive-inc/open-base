import { z } from "zod"
import { CreditLimitChangeValue } from "@open-base/core/external/credit-limit/domain/values/credit-limit-change.value"

const id = z.uuid().lowercase()

/** 与信の限度額の一つの版。見直す日と承認の番号は、無ければ null で渡す。 */
export const creditLimitInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    counterparty_id: id,
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: z.string().trim().min(1).max(200),
    currency: z.string().regex(/^[A-Z]{3}$/),
    /** 通貨の最小の単位の額。0 は、掛けでは売らないことを表す。 */
    limit_minor: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
    effective_on: z.iso.date(),
    review_on: z.iso.date().nullable(),
    /** その額にする根拠。承認する人が読む。 */
    basis: z.string().trim().min(1),
    status: z.enum(["requested", "approved", "withdrawn"]),
    /** 承認した申請の番号。承認の記録だけに付ける。 */
    application_number: z.number().int().positive().max(2147483647).nullable(),
    /** この版を足した理由。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(CreditLimitChangeValue.isConsistent, "inconsistent credit limit")
