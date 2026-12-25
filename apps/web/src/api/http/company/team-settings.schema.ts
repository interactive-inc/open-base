import { z } from "zod"

/** チームの設定を置き換える入力。HTTP と MCP が同じ形を受け取る。 */
export const teamSettingsSchema = z.strictObject({
  expected_version: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  name: z.string().trim().min(1).max(200),
  purpose: z.string().trim().max(1000),
  /** null は、会社の全体の下に置く。 */
  parent_id: z.string().min(1).max(128).nullable(),
  charted: z.boolean(),
  archived: z.boolean(),
})
