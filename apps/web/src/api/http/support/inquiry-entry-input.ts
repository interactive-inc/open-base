import { z } from "zod"

const id = z.uuid().lowercase()

const channel = z.enum(["email", "phone", "form", "chat", "in_person", "other"])

/** 対応の経過の一件。相手への回答は送った経路を持ち、社内のメモは経路を持たない。 */
export const inquiryEntryInputSchema = z
  .strictObject({
    id,
    expected_revision: z.literal(0),
    inquiry_id: id,
    kind: z.enum(["response", "note"]),
    channel: channel.nullable(),
    corrects_id: id.nullable(),
    body: z.string().trim().min(1).max(20000),
  })
  .refine(
    (value) => (value.kind === "response") === (value.channel !== null),
    "a response has a channel and a note has none",
  )
  .refine((value) => value.corrects_id !== value.id, "an entry cannot correct itself")
