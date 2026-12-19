import { z } from "zod"
import {
  journalApplicationNumberSchema,
  journalCodeSchema,
  journalDateSchema,
  journalExpectedRevisionSchema,
  journalMinorSchema,
  journalNoteSchema,
  journalTextSchema,
  sumMinor,
} from "@open-base/core/accounting/journal/domain/schemas/journal-field.schema"

const token = z.string().regex(/^[a-z][a-z_]{0,39}$/)

/**
 * 明細の消費税の区分と、税率を選ぶ取引の日付。区分と日付の根拠の値は消費税の公開操作が検証する。
 * 業務context同士は依存しないため、ここでは形だけを確かめる。
 */
const lineTax = z.strictObject({
  category: token,
  taxed_on: journalDateSchema,
  date_basis: token,
  transitional: z.record(token, z.string().min(1).max(40)).nullable(),
})

/**
 * 仕訳の一行。`role` が `tax` の行は、同じ側の課税の行に掛かる消費税（仮受・仮払）を記録する。
 * `tax` を持つ行が税額を計算する対象で、税抜か税込かは仕訳の `tax.price_basis` で決める。
 */
export const journalLineSchema = z
  .strictObject({
    side: z.enum(["debit", "credit"]),
    account_code: journalCodeSchema,
    sub_account_code: journalCodeSchema.nullable(),
    amount_minor: journalMinorSchema,
    role: z.enum(["amount", "tax"]),
    tax: lineTax.nullable(),
    memo: journalTextSchema.nullable(),
  })
  .refine((line) => line.role === "amount" || line.tax === null, "tax line cannot be taxed")
export type JournalLine = z.infer<typeof journalLineSchema>

/** 仕訳の元になった他のcontextの記録。同じ記録から下書きを二つ作らない。 */
export const journalSourceSchema = z.strictObject({
  context: z.string().regex(/^[a-z][a-z_-]{0,39}$/),
  record_id: z
    .string()
    .min(1)
    .max(100)
    .regex(/^[0-9A-Za-z_.:-]+$/),
  revision: z.number().int().min(1).max(2147483647),
})

/** 元帳と証憑を結ぶ添付。内容のハッシュと名前を固定し、Systemの添付と照合する。 */
export const journalEvidenceSchema = z.strictObject({
  attachment_id: z.uuid(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})
export type JournalEvidence = z.infer<typeof journalEvidenceSchema>

const change = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({ type: z.literal("revised") }),
  z.strictObject({ type: z.literal("posted"), application_number: journalApplicationNumberSchema }),
  z.strictObject({ type: z.literal("discarded") }),
])

const STATUS_OF = {
  drafted: "draft",
  revised: "draft",
  posted: "posted",
  discarded: "discarded",
} as const

/**
 * 仕訳の一つの版。下書きを足し、訂正し、承認を受けた版を計上するか、下書きを取り消す。
 * 計上した仕訳の訂正は `corrects` で元の仕訳を指す取消の仕訳（`reversal`）と、
 * 新しい仕訳（`replacement`）で行う。
 */
export const journalEntryFieldsSchema = z.strictObject({
  id: z.uuid(),
  expected_revision: journalExpectedRevisionSchema,
  entry_date: journalDateSchema,
  description: journalTextSchema,
  counterparty: z
    .strictObject({
      id: z.uuid(),
      revision: z.number().int().min(1).max(2147483647),
      name: journalTextSchema,
    })
    .nullable(),
  lines: z.array(journalLineSchema).min(2).max(1000),
  tax: z
    .strictObject({
      price_basis: z.enum(["exclusive", "inclusive"]),
      rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
    })
    .nullable(),
  source: journalSourceSchema.nullable(),
  corrects: z
    .strictObject({ entry_id: z.uuid(), kind: z.enum(["reversal", "replacement"]) })
    .nullable(),
  evidence: z.array(journalEvidenceSchema).max(50),
  status: z.enum(["draft", "posted", "discarded"]),
  change,
  reason: journalNoteSchema,
})
type JournalEntryFields = z.infer<typeof journalEntryFieldsSchema>

/** 借方と貸方の合計。 */
export function journalSides(lines: readonly JournalLine[]) {
  const of = (side: JournalLine["side"]) =>
    sumMinor(lines.filter((line) => line.side === side).map((line) => line.amount_minor))
  return { debit: of("debit"), credit: of("credit") }
}

/** 借方と貸方の合計が一致し、どちらも正で、合計が安全な整数に収まる。 */
export function isBalancedJournalEntry(entry: Pick<JournalEntryFields, "lines">) {
  const { debit, credit } = journalSides(entry.lines)
  return debit > 0n && debit === credit && debit <= BigInt(Number.MAX_SAFE_INTEGER)
}

/** 一つの版の中で成り立つ、貸借の一致の他の規則。税の設定と明細が食い違わない。 */
export function isConsistentJournalEntry(entry: JournalEntryFields) {
  const ids = entry.evidence.map((item) => item.attachment_id)
  const taxed = entry.lines.some((line) => line.tax !== null || line.role === "tax")
  return (
    (entry.tax !== null || !taxed) &&
    (entry.tax?.price_basis !== "inclusive" || entry.lines.every((line) => line.role !== "tax")) &&
    STATUS_OF[entry.change.type] === entry.status &&
    new Set(ids).size === ids.length
  )
}

export const journalEntryCommandSchema = journalEntryFieldsSchema
  .refine(isBalancedJournalEntry, "journal_entry_unbalanced")
  .refine(isConsistentJournalEntry, "inconsistent journal entry")
export type JournalEntryCommand = z.infer<typeof journalEntryCommandSchema>
