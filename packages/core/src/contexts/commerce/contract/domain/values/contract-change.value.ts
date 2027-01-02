import { z } from "zod"
import { sameJson } from "@open-base/core/lib/utils"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  reference: string | null
  counterparty_id: string
  counterparty_revision: number
  counterparty_name: string
  counterparty_role: "customer" | "supplier" | "partner"
  owner_employee_id: string | null
  counterparty_person_id?: string | null | undefined
  kind:
    | "other"
    | "sale"
    | "contracting"
    | "quasi_mandate"
    | "dispatch"
    | "license"
    | "lease"
    | "nondisclosure"
    | "master"
  consumer: boolean
  formation: "electronic" | "paper"
  concluded_on: string | null
  starts_on: string
  ends_on: string | null
  renewal:
    | { type: "none" }
    | { type: "automatic"; term_months: number; notice_days: number }
    | { type: "negotiated"; notice_days: number }
  termination_notice_days: number | null
  pricing:
    | { method: "none" }
    | { method: "fixed"; currency: string; amount_minor: number; limit_orders?: boolean }
    | {
        method: "recurring"
        currency: string
        amount_minor: number
        interval: "monthly" | "quarterly" | "yearly"
      }
    | { method: "unit"; currency: string; unit_minor: number; unit: string }
  pricing_note: string | null
  obligations: { party: "self" | "counterparty"; description: string; due_on: string | null }[]
  terms: string | null
  documents: {
    attachment_id: string
    sha256: string
    file_name: string
    content_type: string
    byte_size: number
  }[]
  status: "draft" | "active" | "terminated" | "voided"
  termination: {
    notified_on: string
    terminated_on: string
    initiated_by: "self" | "counterparty" | "mutual"
  } | null
  change:
    | { type: "drafted" }
    | { type: "concluded" }
    | { type: "amended"; agreed_on: string; effective_on: string }
    | { type: "renewed"; decided_on: string }
    | { type: "corrected" }
    | { type: "terminated" }
    | { type: "voided" }
  reason: string
}>

/** 一覧と帳票に一行で出すので、200字まで。 */
const text = z.string().trim().min(1).max(200)
/** 履歴に並べて読む文なので、1000字まで。条文は `terms` に書く。 */
const note = z.string().trim().min(1).max(1000)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")
/** 終了日から引いて期限の日付を求めるので、日付の範囲を出ない10年まで。 */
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
  /** 一つの義務の要点なので、500字まで。条文は `terms` に書く。 */
  description: z.string().trim().min(1).max(500),
  due_on: date.nullable(),
})
const original = z.strictObject({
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

const schema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: text,
    /** 書面と突き合わせる番号なので、100字まで。 */
    reference: z.string().trim().min(1).max(100).nullable(),
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: text,
    counterparty_role: z.enum(["customer", "supplier", "partner"]),
    /** 更新や終了の判断が近いことを知らせる、担当の従業員。会社の従業員の ID の形に合わせる。 */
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
    /** 締結した日。締結前の版と、締結しないまま取り消した版では null。 */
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
  })
  .refine((value) => ContractChangeValue.isConsistent(value), "inconsistent contract")

/**
 * 利用者が送る契約の一つの版。締結前の版、締結、変更、更新、訂正、解約、取消を `change` で区別する。版をまたぐ規則は
 * `ContractEntity` が持つ。
 */
export class ContractChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly reference
  readonly counterparty_id
  readonly counterparty_revision
  readonly counterparty_name
  readonly counterparty_role
  readonly owner_employee_id
  readonly counterparty_person_id
  readonly kind
  readonly consumer
  readonly formation
  readonly concluded_on
  readonly starts_on
  readonly ends_on
  readonly renewal
  readonly termination_notice_days
  readonly pricing
  readonly pricing_note
  readonly obligations
  readonly terms
  readonly documents
  readonly status
  readonly termination
  readonly change
  readonly reason

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.reference = value.reference
    this.counterparty_id = value.counterparty_id
    this.counterparty_revision = value.counterparty_revision
    this.counterparty_name = value.counterparty_name
    this.counterparty_role = value.counterparty_role
    this.owner_employee_id = value.owner_employee_id
    this.counterparty_person_id = value.counterparty_person_id
    this.kind = value.kind
    this.consumer = value.consumer
    this.formation = value.formation
    this.concluded_on = value.concluded_on
    this.starts_on = value.starts_on
    this.ends_on = value.ends_on
    this.renewal = value.renewal
    this.termination_notice_days = value.termination_notice_days
    this.pricing = value.pricing
    this.pricing_note = value.pricing_note
    this.obligations = value.obligations
    this.terms = value.terms
    this.documents = value.documents
    this.status = value.status
    this.termination = value.termination
    this.change = value.change
    this.reason = value.reason
    Object.freeze(this)
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /**
   * 有効な契約で次に判断が要る日。更新の定めがあれば終了日から更新の申し出の日数を引いた日、
   * 無ければ終了日。終了日の無い契約と、締結前の契約、解約・取消した契約は null。
   */
  get deadlineOn() {
    if (this.status !== "active" || this.ends_on === null) {
      return null
    }

    return this.renewal.type === "none"
      ? this.ends_on
      : ContractChangeValue.shiftDate(this.ends_on, -this.renewal.notice_days)
  }

  /** 更新した期間が始まる日。終了日の翌日で、終了日の無い契約は null。 */
  get renewsOn() {
    return this.ends_on === null ? null : ContractChangeValue.shiftDate(this.ends_on, 1)
  }

  /** 前の版と違う従業員を担当にするか。担当にする版だけで、在籍を確かめる。 */
  changesOwner(previous: ContractChangeValue | null) {
    return this.owner_employee_id !== null && this.owner_employee_id !== previous?.owner_employee_id
  }

  /** 省いた相手の担当に、前の版のものを引き継ぐ。前の版が無ければ、担当を指さない。 */
  carriedFrom(previous: ContractChangeValue | null) {
    return new ContractChangeValue({
      id: this.id,
      expected_revision: this.expected_revision,
      name: this.name,
      reference: this.reference,
      counterparty_id: this.counterparty_id,
      counterparty_revision: this.counterparty_revision,
      counterparty_name: this.counterparty_name,
      counterparty_role: this.counterparty_role,
      owner_employee_id: this.owner_employee_id,
      counterparty_person_id:
        this.counterparty_person_id === undefined
          ? (previous?.counterparty_person_id ?? null)
          : this.counterparty_person_id,
      kind: this.kind,
      consumer: this.consumer,
      formation: this.formation,
      concluded_on: this.concluded_on,
      starts_on: this.starts_on,
      ends_on: this.ends_on,
      renewal: this.renewal,
      termination_notice_days: this.termination_notice_days,
      pricing:
        this.pricing.method === "fixed" &&
        this.pricing.limit_orders === undefined &&
        previous?.pricing.method === "fixed" &&
        previous.pricing.limit_orders !== undefined
          ? { ...this.pricing, limit_orders: previous.pricing.limit_orders }
          : this.pricing,
      pricing_note: this.pricing_note,
      obligations: this.obligations,
      terms: this.terms,
      documents: this.documents,
      status: this.status,
      termination: this.termination,
      change: this.change,
      reason: this.reason,
    })
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: ContractChangeValue) {
    return sameJson(this, other)
  }

  /**
   * 一つの版の中で成り立つ規則。締結した版は締結日を必ず持ち、締結前の版は持たない。条件の文は、原本に書いてあれば省ける。
   * 条件の文も原本も無い版は、何を合意したかを誰も確かめられないので断る。
   */
  static isConsistent(this: void, contract: Props) {
    const ids = contract.documents.map((document) => document.attachment_id)
    const concluded = contract.concluded_on !== null

    const status = {
      drafted: ["draft"],
      concluded: ["active"],
      amended: ["active"],
      renewed: ["active"],
      corrected: ["active", "terminated"],
      terminated: ["terminated"],
      voided: ["voided"],
    }[contract.change.type]

    return (
      (contract.pricing.method !== "fixed" ||
        !contract.pricing.limit_orders ||
        contract.counterparty_role === "customer") &&
      (contract.ends_on === null || contract.starts_on <= contract.ends_on) &&
      (contract.renewal.type === "none" || contract.ends_on !== null) &&
      new Set(ids).size === ids.length &&
      status.includes(contract.status) &&
      (contract.terms !== null || ids.length > 0) &&
      (contract.status === "voided" ||
        (concluded === (contract.status !== "draft") &&
          (contract.termination !== null) === (contract.status === "terminated")))
    )
  }

  /** 暦日を日数だけずらす。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
  private static shiftDate(on: string, count: number) {
    return new Date(Date.parse(`${on}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10)
  }
}
