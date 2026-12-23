import { z } from "zod"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const text = (max: number) => z.string().trim().min(1).max(max)

/** 二つ目からの版の理由。最初の版では null。 */
const reason = text(1000).nullable()

/** アルコール検知器の一つの版。 */
export const alcoholDetectorInputSchema = z.strictObject({
  id,
  expected_revision: revision,
  label: text(100),
  home_base: text(200),
  status: z.enum(["in_use", "retired"]),
  reason,
})
