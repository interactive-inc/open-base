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
  z.strictObject({ method: z.literal("fixed"), currency, amount_minor: money }),
  z.strictObject({
    method: z.literal("recurring"),
    currency,
    amount_minor: money,
    interval: z.enum(["monthly", "quarterly", "yearly"]),
  }),
  z.strictObject({ method: z.literal("unit"), currency, unit_minor: money, unit: text }),
])
const obligation = z.strictObject({
  party: z.enum(["self", "counterparty"]),
  description: z.string().trim().min(1).max(500),
  due_on: date.nullable(),
})
export const contractDocumentSchema = z.strictObject({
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
  z.strictObject({ type: z.literal("amended"), agreed_on: date, effective_on: date }),
  z.strictObject({ type: z.literal("renewed"), decided_on: date }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("terminated") }),
  z.strictObject({ type: z.literal("voided") }),
])

/** 契約の一つの版。締結、変更、更新、訂正、解約、取消を `change` で区別する。 */
export const contractFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: z.number().int().min(0).max(2147483646),
  name: text,
  reference: z.string().trim().min(1).max(100).nullable(),
  counterparty_id: z.uuid(),
  counterparty_revision: z.number().int().min(1).max(2147483647),
  counterparty_name: text,
  counterparty_role: z.enum(["customer", "supplier", "partner"]),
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
  concluded_on: date,
  starts_on: date,
  ends_on: date.nullable(),
  renewal,
  termination_notice_days: days.nullable(),
  pricing,
  pricing_note: note.nullable(),
  obligations: z.array(obligation).max(50),
  terms: z.string().trim().min(1).max(4000),
  documents: z.array(contractDocumentSchema).max(50),
  status: z.enum(["active", "terminated", "voided"]),
  termination: termination.nullable(),
  change,
  reason: note,
})
type ContractFields = z.infer<typeof contractFieldsSchema>

/** 一つの版の中で成り立つ規則。版をまたぐ規則は `ContractEntity` が持つ。 */
export function isConsistentContract(contract: ContractFields) {
  const ids = contract.documents.map((document) => document.attachment_id)
  const status = {
    concluded: ["active"],
    amended: ["active"],
    renewed: ["active"],
    corrected: ["active", "terminated"],
    terminated: ["terminated"],
    voided: ["voided"],
  }[contract.change.type]
  return (
    (contract.ends_on === null || contract.starts_on <= contract.ends_on) &&
    (contract.renewal.type === "none" || contract.ends_on !== null) &&
    new Set(ids).size === ids.length &&
    status.includes(contract.status) &&
    (contract.status !== "active" || contract.termination === null) &&
    (contract.status !== "terminated" || contract.termination !== null)
  )
}

export const contractCommandSchema = contractFieldsSchema.refine(
  isConsistentContract,
  "inconsistent contract",
)
export type ContractCommand = z.infer<typeof contractCommandSchema>
export type ContractDocument = z.infer<typeof contractDocumentSchema>
