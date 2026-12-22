import { z } from "zod"

const text = z.string().trim().min(1).max(200)
const note = z.string().trim().min(1).max(1000)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
const days = z.number().int().min(0).max(3650)
const money = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER)
const currency = z.string().regex(/^[A-Z]{3}$/)

const renewal = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("none") }),
  z.strictObject({
    type: z.literal("automatic"),
    term_months: z.number().int().min(1).max(120),
    notice_days: days,
  }),
  z.strictObject({ type: z.literal("negotiated"), notice_days: days }),
])
const pricing = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("none") }),
  z.strictObject({
    method: z.literal("fixed"),
    currency: currency,
    amount_minor: money,
  }),
  z.strictObject({
    method: z.literal("recurring"),
    currency: currency,
    amount_minor: money,
    interval: z.enum(["monthly", "quarterly", "yearly"]),
  }),
  z.strictObject({
    method: z.literal("unit"),
    currency: currency,
    unit_minor: money,
    unit: text,
  }),
])
const obligation = z.strictObject({
  party: z.enum(["self", "counterparty"]),
  description: z.string().trim().min(1).max(500),
  due_on: date.nullable(),
})
const documentSchema = z.strictObject({
  attachment_id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})
const termination = z
  .strictObject({
    notified_on: date,
    terminated_on: date,
    initiated_by: z.enum(["self", "counterparty", "mutual"]),
  })
  .refine((value) => value.notified_on <= value.terminated_on, "notice after termination")
const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("concluded") }),
  z.strictObject({
    type: z.literal("amended"),
    agreed_on: date,
    effective_on: date,
  }),
  z.strictObject({ type: z.literal("renewed"), decided_on: date }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("terminated") }),
  z.strictObject({ type: z.literal("voided") }),
])

/** 契約の一つの版。締結、変更、更新、訂正、解約、取消を `change` で区別する。 */
export const contractFields = Object.freeze({
  change,
  date,
  days,
  documentSchema,
  note,
  obligation,
  pricing,
  renewal,
  termination,
  text,
})
