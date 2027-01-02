import { z } from "zod"

const id = z.uuid().lowercase()

/** 標準の時間単価の一つの版。会社に共通の単価では、案件を null で渡す。 */
export const laborRateInputSchema = z.strictObject({
  id,
  expected_revision: z.number().int().min(0).max(2147483646),
  /** この単価を使う案件。最初の版から変えない。 */
  project_id: id.nullable(),
  /** 一時間の原価（円）。個人の給与を推測できない標準の単価にする。 */
  hourly_yen: z.number().int().positive().max(100_000_000),
  effective_on: z.iso.date(),
  status: z.enum(["active", "withdrawn"]),
  /** この版を足した理由。 */
  reason: z.string().trim().min(1).max(1000),
})
