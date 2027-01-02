import { z } from "zod"
import { CashMovementChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-movement-change.value"

/** 入出金の一つの版。 */
export const cashMovementInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 口座は最初の版から変えない。 */
    account_id: z.uuid().lowercase(),
    moved_on: z.iso.date(),
    /** 通貨の最小の単位の整数。入金は正、出金は負の額にする。0は受けない。 */
    amount_minor: z
      .number()
      .int()
      .min(-1_000_000_000_000_000)
      .max(1_000_000_000_000_000)
      .refine((value) => value !== 0, "zero movement"),
    description: z.string().trim().min(1).max(200),
    /** この出金で払った、承認した支払依頼。 */
    payment_request_id: z.uuid().lowercase().nullable(),
    status: z.enum(["recorded", "voided"]),
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(CashMovementChangeValue.isConsistent, "inconsistent cash movement")
