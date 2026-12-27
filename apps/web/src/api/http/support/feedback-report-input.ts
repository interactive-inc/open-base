import { z } from "zod"

const id = z.uuid().lowercase()

/** 使う人の報告。題は一行、本文はMarkdown。 */
export const feedbackReportInputSchema = z.strictObject({
  id,
  type: z.enum(["bug", "request", "question"]),
  title: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .regex(/^[^\r\n]*$/),
  body: z.string().trim().min(1).max(10000),
  label_ids: z
    .array(id)
    .max(20)
    .refine((ids) => new Set(ids).size === ids.length, "duplicate label")
    .default([]),
})
