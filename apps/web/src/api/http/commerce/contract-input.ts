import { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"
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
    term_months: z.number().int().min(1),
    notice_days: days,
  }),
  z.strictObject({ type: z.literal("negotiated"), notice_days: days }),
])
const pricing = z.discriminatedUnion("method", [
  z.strictObject({ method: z.literal("none") }),
  z.strictObject({
    method: z.literal("fixed"),
    currency,
    amount_minor: money,
    limit_orders: z.boolean().optional(),
  }),
  z.strictObject({
    method: z.literal("recurring"),
    currency,
    amount_minor: money,
    interval: z.enum(["monthly", "quarterly", "yearly"]),
  }),
  z.strictObject({
    method: z.literal("unit"),
    currency,
    unit_minor: money,
    unit: text,
  }),
])
const obligation = z.strictObject({
  party: z.enum(["self", "counterparty"]),
  description: z.string().trim().min(1).max(500),
  due_on: date.nullable(),
})
const original = z.strictObject({
  attachment_id: z.uuid().lowercase(),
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
const operation = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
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

/**
 * 契約の一つの版。締結前の版、締結、変更、更新、訂正、解約、取消を `change` で区別する。直すときも、自社の担当を必ず送る。
 * 書き忘れて前の担当を消すことを防ぐ。
 */
export const contractInputSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    reference: z.string().trim().min(1).max(100).nullable(),
    counterparty_id: z.uuid().lowercase(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: text,
    counterparty_role: z.enum(["customer", "supplier", "partner"]),
    /** 更新や終了の判断が近いことを知らせる、担当の従業員。決まっていなければ null。 */
    owner_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    /** 相手の担当の、社外の人物。省いた版は前の版のものを引き継ぎ、null で外す。 */
    counterparty_person_id: z.uuid().lowercase().nullable().optional(),
    kind: z.enum([
      "sale",
      "contracting",
      "quasi_mandate",
      "dispatch",
      "license",
      "lease",
      "nondisclosure",
      "master",
      "other",
    ]),
    consumer: z.boolean(),
    formation: z.enum(["electronic", "paper"]),
    /** 締結した日。締結前なら null。 */
    concluded_on: date.nullable(),
    starts_on: date,
    ends_on: date.nullable(),
    renewal,
    termination_notice_days: days.nullable(),
    pricing,
    pricing_note: note.nullable(),
    obligations: z.array(obligation),
    /** 条件の文。原本に書いてあるなら null。 */
    terms: z.string().trim().min(1).nullable(),
    documents: z.array(original),
    status: z.enum(["draft", "active", "terminated", "voided"]),
    termination: termination.nullable(),
    change: operation,
    reason: note,
    prepare_approval: z.literal(true).optional(),
    application_number: z.number().int().positive().optional(),
  })
  .refine(ContractChangeValue.isConsistent, "inconsistent contract")
