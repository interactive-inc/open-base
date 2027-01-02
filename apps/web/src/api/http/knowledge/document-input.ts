import { z } from "zod"
import { ArticleChangeValue } from "@open-base/core/knowledge/document/domain/values/article-change.value"
import { ArticleContentValue } from "@open-base/core/knowledge/document/domain/values/article-content.value"

const text = z.string().trim().min(1).max(200)

const contentSchema = z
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
    sources: z
      .array(
        z.strictObject({
          id: z.uuid().lowercase(),
          revision: z.number().int().positive(),
          locator: text,
          relation: z.enum(["supports", "disputes", "answers", "replaces"]),
        }),
      )
      .max(12),
  })
  .refine(ArticleContentValue.isWellFormed)

/** 資料の一つの版。内容は下書きのときだけ渡す。 */
export const documentInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().nonnegative().max(2147483646),
    action: z.enum(["draft", "publish", "verify", "dispute", "withdraw"]),
    content: contentSchema.optional(),
    /** 理由。省ける。書いたときは版に残す。決定の記録（`decision`）は省けない。 */
    reason: z.string().trim().min(1).max(500).optional(),
  })
  .refine(ArticleChangeValue.isWellFormed)
  .refine(ArticleChangeValue.acceptsText, "individual_number_detected")
