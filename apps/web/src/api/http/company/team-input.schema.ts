import { z } from "zod"

/** チームを作る入力。HTTP と MCP が同じ形を受け取る。 */
export const teamInputSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  purpose: z.string().trim().max(1000),
  /** null は、会社の全体の下に置く。 */
  parent_id: z.string().min(1).max(128).nullable(),
  /** 記録を読める人を、一員と、上の集まりの一員までに絞る。 */
  private: z.boolean(),
  /** 一員と組織を管理する人のほかには、チームがあることも見せない。必ず非公開になり、後から変えられない。 */
  undisclosed: z.boolean(),
  charted: z.boolean(),
})
