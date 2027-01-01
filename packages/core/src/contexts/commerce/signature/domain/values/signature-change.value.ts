import { hasUniqueKeys, omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  subject: {
    type: "opportunity" | "quotation" | "contract" | "purchase"
    id: string
    revision: number
  } | null
  signers: {
    name: string
    contact: { id: string; revision: number } | null
    signed_on: string | null
  }[]
  documents: {
    role: "original" | "signed"
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  external_document: { service: string; id: string } | null
  status: "prepared" | "sent" | "completed" | "cancelled"
  sent_on: string | null
  expires_on?: string | null | undefined
  completed_on: string | null
  transaction?:
    | {
        on: string
        counterparty_name: string
        currency: string | null
        amount_minor: number | null
      }
    | null
    | undefined
  reason: string
}>

/** 一覧に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)
const id = z.uuid().lowercase()
const revision = z.number().int().min(1).max(2147483647)

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    subject: z
      .strictObject({
        type: z.enum(["opportunity", "quotation", "contract", "purchase"]),
        id,
        revision,
      })
      .nullable(),
    signers: z.array(
      z.strictObject({
        name: text,
        contact: z.strictObject({ id, revision }).nullable(),
        signed_on: z.iso.date().nullable(),
      }),
    ),
    documents: z.array(
      z.strictObject({
        role: z.enum(["original", "signed"]),
        attachment_id: id,
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
        file_name: z.string().min(1).max(255),
        content_type: z.string().min(1).max(255),
        byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
      }),
    ),
    external_document: z
      .strictObject({
        service: text,
        /** 見た目が同じで字の違う ID を、別の書類と数えないように、目に見える英数字と記号だけを受ける。 */
        id: text.regex(/^[\x21-\x7e]+$/),
      })
      .nullable(),
    status: z.enum(["prepared", "sent", "completed", "cancelled"]),
    sent_on: z.iso.date().nullable(),
    /** 署名を待つ期限の日。省いた版は前の版のものを引き継ぎ、null で期限なしにする。 */
    expires_on: z.iso.date().nullable().optional(),
    completed_on: z.iso.date().nullable(),
    /** 書類に記載された取引。金額の記載が無いときは金額と通貨を共に null にする。 */
    transaction: z
      .strictObject({
        on: z.iso.date(),
        counterparty_name: text,
        currency: z
          .string()
          .regex(/^[A-Z]{3}$/)
          .nullable(),
        amount_minor: z.number().int().nullable(),
      })
      .nullable()
      .optional(),
    /** この版を足した理由。履歴に並べて読むので、1000字まで。 */
    reason: z.string().trim().min(1).max(1000),
  })
  .refine((signature) => SignatureChangeValue.isConsistent(signature), "inconsistent signature")

/**
 * 署名の記録の一つの版。書類を、だれに署名してもらうために準備し（prepared）、外の署名の製品から送り（sent）、いつ締結したか
 * （completed）、取り消したか（cancelled）を持つ。版をまたぐ規則は `SignatureEntity` が持つ。
 */
export class SignatureChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly subject
  readonly signers
  readonly documents
  readonly external_document
  readonly status
  readonly sent_on
  readonly expires_on
  readonly transaction
  readonly completed_on
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.subject = value.subject
    this.signers = value.signers
    this.documents = value.documents
    this.external_document = value.external_document
    this.status = value.status
    this.sent_on = value.sent_on
    this.expires_on = value.expires_on
    this.transaction = value.transaction
    this.completed_on = value.completed_on
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 宛先から、締結するまで決まらない署名した日を除いたもの。 */
  get recipients() {
    return this.signers.map((signer) => omitKeys(signer, ["signed_on"]))
  }

  /** 同じ中身の書類を二つ持つか。同じ結果が二度届くと、同じ原本を別の添付として預けて足そうとする。 */
  get repeatsDocument() {
    return !hasUniqueKeys(this.documents, (document) => document.sha256)
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: SignatureChangeValue) {
    return sameJson(this, other)
  }

  /** 省いた期限と取引の検索項目は、前の版から引き継ぐ。 */
  carriedFrom(previous: SignatureChangeValue | null) {
    return new SignatureChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      name: this.name,
      subject: this.subject,
      signers: this.signers,
      documents: this.documents,
      external_document: this.external_document,
      status: this.status,
      sent_on: this.sent_on,
      expires_on: this.expires_on === undefined ? (previous?.expires_on ?? null) : this.expires_on,
      transaction:
        this.transaction === undefined ? (previous?.transaction ?? null) : this.transaction,
      completed_on: this.completed_on,
      reason: this.reason,
    })
  }

  /** 署名や書類を変えず、取引の検索項目だけを追加・訂正する版か。 */
  reindexes(previous: SignatureChangeValue) {
    const fields = ["transaction", "expected_revision", "reason"] as const

    return (
      this.transaction != null &&
      !sameJson(this.transaction, previous.transaction) &&
      sameJson(omitKeys(this, fields), omitKeys(previous, fields))
    )
  }

  /** 期限の過ぎた後に送ったことになるか。 */
  get isSentAfterExpiry() {
    return Boolean(this.sent_on && this.expires_on && this.sent_on > this.expires_on)
  }

  /** 送った日か締結の日が、渡した日より後か。 */
  isDatedAfter(day: string) {
    return [this.sent_on, this.completed_on].some((on) => on !== null && on > day)
  }

  /**
   * 状態と項目が合うか。送った日と外の書類は、準備の版が持たず、送った版が必ず持つ。締結の日、署名した日、返ってきた原本は、
   * 締結した版だけが持つ。締結した版は、だれが何に署名したかを後から確かめられるように、宛先と、外の書類か書類か指す先の
   * どれかを持つ。
   */
  static isConsistent(
    this: void,
    signature: Omit<Props, "id" | "expected_revision" | "name" | "reason">,
  ) {
    if (
      signature.transaction &&
      (signature.transaction.amount_minor === null) !== (signature.transaction.currency === null)
    ) {
      return false
    }

    const completedOn = signature.completed_on
    const signedOn = signature.signers.map((signer) => signer.signed_on)

    if (signature.status === "completed") {
      return (
        completedOn !== null &&
        signedOn.length > 0 &&
        (signature.external_document !== null ||
          signature.documents.length > 0 ||
          signature.subject !== null) &&
        [completedOn, ...signedOn].every(
          (on) => on === null || ((signature.sent_on ?? on) <= on && on <= completedOn),
        )
      )
    }

    return (
      completedOn === null &&
      signedOn.every((on) => on === null) &&
      signature.documents.every((document) => document.role === "original") &&
      (signature.external_document === null) === (signature.sent_on === null) &&
      (signature.status !== "prepared" || signature.sent_on === null) &&
      (signature.status !== "sent" || (signature.sent_on !== null && signedOn.length > 0))
    )
  }
}
