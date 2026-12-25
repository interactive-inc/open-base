import { z } from "zod"

/** 会社が決める商談の段階の一つの版。 */
export const opportunityStageInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: z.string().trim().min(1).max(200),
    /** 終わりの種類。`open` は進行中、`won` は受注、`lost` は失注。 */
    outcome: z.enum(["open", "won", "lost"]),
    /** 受注に至ると見込む割合。整数の百分率。 */
    probability: z.number().int().min(0).max(100),
    /** 並び順。小さい順に並べる。 */
    position: z.number().int().nonnegative(),
    /** `inactive` は、新しく商談を移せない段階。 */
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(1000).optional(),
  })
  .refine(
    (item) => item.outcome !== "won" || item.probability === 100,
    "a won stage has a probability of 100",
  )
  .refine(
    (item) => item.outcome !== "lost" || item.probability === 0,
    "a lost stage has a probability of 0",
  )
