import { z } from "zod"
import { regulationEventRules } from "@open-base/core/governance/regulation/lib/regulation-event-rules"

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const revision = z.number().int().min(1).max(2147483647)
const note = z.string().trim().min(1).max(1000)

export const regulationEventCommandSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("notified"),
    revision,
    occurred_on: date,
    method: z.enum(regulationEventRules.REGULATION_NOTICE_METHODS),
    note: note.nullable(),
  }),
  z.strictObject({ kind: z.literal("filed"), revision, occurred_on: date, note: note.nullable() }),
  z.strictObject({
    kind: z.literal("consulted"),
    revision,
    occurred_on: date,
    note: note.nullable(),
  }),
  z.strictObject({ kind: z.literal("reminded"), revision, note: note.nullable() }),
  /** 取消には理由を必須にする。 */
  z.strictObject({ kind: z.literal("retracted"), event_id: z.uuid().lowercase(), note }),
])
