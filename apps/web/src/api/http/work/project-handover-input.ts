import { z } from "zod"

const id = z.uuid().lowercase()
const owner = { owner_employee_id: z.string().regex(/^\S{1,128}$/) }

/** 退職した責任者の限定案件の確認と、版を指定した後任への引き継ぎ。 */
export const projectHandoverInputSchema = z.discriminatedUnion("action", [
  z.strictObject({ ...owner, action: z.literal("list"), after: id.optional() }),
  z.strictObject({
    ...owner,
    action: z.literal("transfer"),
    id,
    expected_revision: z.number().int().min(1).max(2147483646),
    successor_employee_id: z.string().regex(/^\S{1,128}$/),
    reason: z.string().trim().min(1).max(3000),
  }),
])
