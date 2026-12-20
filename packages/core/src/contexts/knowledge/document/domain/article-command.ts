import { z } from "zod"

const text = z.string().trim().min(1).max(200)
const source = z.strictObject({
  id: z.uuid().lowercase(),
  revision: z.number().int().positive(),
  locator: text,
  relation: z.enum(["supports", "disputes", "answers", "replaces"]),
})
export const articleContentSchema = z
  .strictObject({
    kind: z.enum([
      "document",
      "minutes",
      "procedure",
      "rule",
      "decision",
      "report",
      "issue",
      "proposal",
      "summary",
    ]),
    name: text,
    body: z.string().trim().min(1).max(12000),
    origin: z.enum(["authored", "observation", "statement", "inference"]),
    attribution: text,
    subject: text,
    effective_from: z.iso.date(),
    effective_until: z.iso.date().nullable(),
    readers: z.array(z.uuid().lowercase()).max(50),
    sources: z.array(source).max(12),
  })
  .refine(
    (c) =>
      (!c.effective_until || c.effective_until > c.effective_from) &&
      new Set(c.readers).size === c.readers.length &&
      new Set(c.sources.map((s) => s.id)).size === c.sources.length &&
      (!["summary", "decision"].includes(c.kind) || c.sources.length > 0) &&
      (c.origin !== "inference" || c.sources.length > 0),
  )
export const articleCommandSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
    content: articleContentSchema.optional(),
    /** 理由。省ける。書いたときは版に残す。決定の記録（`decision`）は省けない。 */
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine(
    (c) =>
      (c.action === "draft") === (c.content !== undefined) &&
      !c.content?.sources.some((s) => s.id === c.id),
  )
export type ArticleCommand = z.infer<typeof articleCommandSchema>
