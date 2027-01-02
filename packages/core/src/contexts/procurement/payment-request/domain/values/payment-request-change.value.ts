import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  payee: { name: string; counterparty: { id: string; revision: number } | null }
  currency: string
  amount_minor: number
  issued_on: string
  installments?: { due_on: string; amount_minor: number }[] | undefined
  due_on: string
  method:
    | "bank_transfer"
    | "account_transfer"
    | "cash"
    | "electronic_record_claim"
    | "factoring"
    | "other"
    | null
  bank_account: { id: string; revision: number } | null
  purchase_ids: string[]
  evidence: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
    form: "electronic" | "scan"
    received_on: string
  }[]
  note: string | null
  status: "draft" | "approved" | "voided" | "discarded"
  application_number: number | null
  reason: string
}>

const id = z.uuid().lowercase()
/** 一覧に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)
const recordRevision = z.number().int().min(1).max(2147483647)

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    payee: z.strictObject({
      name: text,
      counterparty: z.strictObject({ id, revision: recordRevision }).nullable(),
    }),
    currency: z.string().regex(/^[A-Z]{3}$/),
    amount_minor: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    issued_on: z.iso.date(),
    installments: z
      .array(z.strictObject({ due_on: z.iso.date(), amount_minor: z.number().int().positive() }))
      .min(2)
      .optional(),
    due_on: z.iso.date(),
    method: z
      .enum([
        "bank_transfer",
        "account_transfer",
        "cash",
        "electronic_record_claim",
        "factoring",
        "other",
      ])
      .nullable(),
    bank_account: z.strictObject({ id, revision: recordRevision }).nullable(),
    purchase_ids: z.array(id),
    evidence: z.array(
      z.strictObject({
        attachment_id: id,
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        file_name: z.string().min(1).max(255),
        content_type: z.string().min(1).max(255),
        byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
        form: z.enum(["electronic", "scan"]),
        received_on: z.iso.date(),
      }),
    ),
    note: z.string().trim().min(1).nullable(),
    status: z.enum(["draft", "approved", "voided", "discarded"]),
    application_number: z.number().int().positive().max(2147483647).nullable(),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((request) => PaymentRequestChangeValue.isConsistent(request), "inconsistent request")

/**
 * 支払依頼の一つの版。誰に（`payee`）、いくら（`amount_minor`、税込、通貨の最小の単位）、いつまでに（`due_on`）、どう払うかと、
 * 根拠の証憑（`evidence`）を持つ。取引先の台帳に無い相手は名前だけを書く。`issued_on` は請求書に書かれた日付で、月末の日付の
 * 請求書が先に届くことがあるので、先の日も書ける。状態は、下書き（draft）、承認された（approved）、承認の後に取り消した
 * （voided）、承認の前に取り下げた（discarded）のどれか。
 *
 * 口座は識別子と版で指し、番号を写さない。番号を読めない人が、支払依頼から読めてしまうため。
 */
export class PaymentRequestChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly payee
  readonly currency
  readonly amount_minor
  readonly issued_on
  readonly installments
  readonly due_on
  readonly method
  readonly bank_account
  readonly purchase_ids
  readonly evidence
  readonly note
  readonly status
  readonly application_number
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.payee = value.payee
    this.currency = value.currency
    this.amount_minor = value.amount_minor
    this.issued_on = value.issued_on
    this.installments = value.installments
    this.due_on = value.due_on
    this.method = value.method
    this.bank_account = value.bank_account
    this.purchase_ids = value.purchase_ids
    this.evidence = value.evidence
    this.note = value.note
    this.status = value.status
    this.application_number = value.application_number
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 取り消しても取り下げてもいない版か。払う先の口座と購買は、この版だけで確かめる。 */
  get isActive() {
    return this.status === "draft" || this.status === "approved"
  }

  /** 承認する人が判断する内容。承認の後は変えない。 */
  get terms() {
    return {
      name: this.name,
      payee: this.payee,
      currency: this.currency,
      amount_minor: this.amount_minor,
      issued_on: this.issued_on,
      due_on: this.due_on,
      installments: this.installments,
      method: this.method,
      bank_account: this.bank_account,
      purchase_ids: this.purchase_ids,
      evidence: this.evidence,
      note: this.note,
    }
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: PaymentRequestChangeValue) {
    return sameJson(this, other)
  }

  /** 前の版の証憑を、外さず、直さず、並びも変えずに持つか。 */
  keepsEvidenceOf(previous: PaymentRequestChangeValue) {
    return sameJson(this.evidence.slice(0, previous.evidence.length), previous.evidence)
  }

  /** 受け取った日が、渡した日より後の証憑があるか。 */
  hasEvidenceReceivedAfter(day: string) {
    return this.evidence.some((item) => item.received_on > day)
  }

  /**
   * 口座と購買は取引先を指した依頼だけが指し、口座は振り込む依頼だけが指すか。引き落としの依頼に振込先が付くと、二重に払う
   * ため。同じ購買と証憑を二度指さず、承認の番号は、承認と取り消しの版だけが必ず持つことも確かめる。
   */
  static isConsistent(this: void, request: Props) {
    const ids = request.evidence.map((item) => item.attachment_id)
    const hashes = request.evidence.map((item) => item.sha256)

    const schedule = request.installments

    if (
      schedule &&
      (schedule[0]?.due_on !== request.due_on ||
        schedule.some(
          (item, index) => index > 0 && item.due_on <= (schedule[index - 1]?.due_on ?? ""),
        ) ||
        schedule.reduce((sum, item) => sum + BigInt(item.amount_minor), 0n) !==
          BigInt(request.amount_minor))
    ) {
      return false
    }

    return (
      (request.payee.counterparty !== null ||
        (request.bank_account === null && request.purchase_ids.length === 0)) &&
      (request.bank_account === null || request.method === "bank_transfer") &&
      new Set(request.purchase_ids).size === request.purchase_ids.length &&
      new Set(ids).size === ids.length &&
      new Set(hashes).size === hashes.length &&
      (request.status === "approved" || request.status === "voided") ===
        (request.application_number !== null)
    )
  }
}
