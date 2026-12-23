import { z } from "zod"

const instant = z.iso.datetime().transform((value) => new Date(value).toISOString())

const reason = z.string().trim().min(1).max(1000)

const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll("\r\n", "\n"))

const digest = z.string().regex(/^[0-9a-f]{64}$/)
export const systemWorkFieldsRules = Object.freeze({ instant, reason, content, digest })
