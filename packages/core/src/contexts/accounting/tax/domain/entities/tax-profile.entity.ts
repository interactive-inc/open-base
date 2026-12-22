import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import {
  type TaxRegistration,
  TaxProfileChangeValue,
} from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

export const taxProfileSnapshotSchema = TaxProfileChangeValue.fieldsSchema
  .extend({ subject_key: z.string().regex(/^(?:self|counterparty:[0-9a-f-]{36})$/) })
  .refine(TaxProfileChangeValue.isConsistent, "inconsistent tax profile")
export type TaxProfileSnapshot = TaxProfileChangeValue & { subject_key: string }
/** 自社か取引先かを一つの文字列にする。同じ相手の有効な登録情報は一つに限る。 */
function taxSubjectKey(subject: TaxProfileChangeValue["subject"]) {
  return subject.type === "self" ? "self" : `counterparty:${subject.counterparty_id}`
}

/**
 * 変更の版では、終わった登録の期間を書き換えない。最後の期間には効力を失う日だけを足せ、
 * 新しい期間は後ろに足す。過去の期間を直すのは訂正の版に限る。
 */
function keepsHistory(previous: readonly TaxRegistration[], next: readonly TaxRegistration[]) {
  const last = previous.at(-1)
  if (!last) {
    return true
  }
  const kept = next[previous.length - 1]
  return (
    sameJson(previous.slice(0, -1), next.slice(0, previous.length - 1)) &&
    kept !== undefined &&
    kept.number === last.number &&
    kept.effective_on === last.effective_on &&
    (last.expires_on === null || kept.expires_on === last.expires_on)
  )
}

/** 取消の版は、取り消す前の内容を変えない。 */
function keepsContent(previous: TaxProfileSnapshot, next: TaxProfileChangeValue) {
  const stored = omitKeys(previous, ["subject_key"])
  const omit = (source: TaxProfileChangeValue) =>
    omitKeys(source, ["expected_revision", "status", "change", "reason"])
  return sameJson(omit(stored), omit(next))
}

function allowsTransition(previous: TaxProfileSnapshot, next: TaxProfileChangeValue) {
  if (taxSubjectKey(next.subject) !== previous.subject_key) {
    return false
  }
  switch (next.change.type) {
    case "registered":
      return false
    case "updated":
      return keepsHistory(previous.registrations, next.registrations)
    case "corrected":
      return true
    case "voided":
      return keepsContent(previous, next)
  }
}

type Props = Readonly<{
  id: string
  expectedRevision: number
  name: string
  subject:
    | { type: "self" }
    | {
        type: "counterparty"
        counterparty_id: string
        counterparty_revision: number
        counterparty_name: string
      }
  taxable: "unknown" | "taxable" | "exempt"
  registrations: { number: string; effective_on: string; expires_on: string | null }[]
  confirmation: {
    checked_on: string
    source: "public_registry" | "invoice" | "declaration"
    note: string | null
  } | null
  invoiceRounding: "floor" | "ceil" | "half_up" | null
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "corrected" } | { type: "voided" }
  reason: string
  subjectKey: string
  checksCounterparty: boolean
}>

/**
 * 消費税の登録情報の版。登録した版は変えず、変更、訂正、取消を新しい版として足す。
 * 取引先の登録情報は、取消を除き、取引先の版と名称を保存と同じバッチで確かめる。
 */
export class TaxProfileEntity {
  readonly id
  readonly expectedRevision
  readonly name
  readonly subject
  readonly taxable
  readonly registrations
  readonly confirmation
  readonly invoiceRounding
  readonly status
  readonly change
  readonly reason
  readonly subjectKey
  readonly checksCounterparty

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.name = props.name
    this.subject = props.subject
    this.taxable = props.taxable
    this.registrations = props.registrations
    this.confirmation = props.confirmation
    this.invoiceRounding = props.invoiceRounding
    this.status = props.status
    this.change = props.change
    this.reason = props.reason
    this.subjectKey = props.subjectKey
    this.checksCounterparty = props.checksCounterparty
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      name: this.name,
      subject: this.subject,
      taxable: this.taxable,
      registrations: this.registrations,
      confirmation: this.confirmation,
      invoice_rounding: this.invoiceRounding,
      status: this.status,
      change: this.change,
      reason: this.reason,
      subject_key: this.subjectKey,
    }
  }

  static change(
    previous: TaxProfileSnapshot | null,
    input: TaxProfileChangeValue,
  ): TaxProfileEntity | ConflictError {
    const next = new TaxProfileChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("tax_profile_revision_conflict")
    }

    if (previous?.status === "voided") {
      return new ConflictError("tax_profile_voided")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_tax_profile_transition")
    }

    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "registered"

    if (!allowed) {
      return new ConflictError("invalid_tax_profile_transition")
    }

    const snapshot = taxProfileSnapshotSchema.parse({
      id: next.id,
      expected_revision: next.expected_revision,
      name: next.name,
      subject: next.subject,
      taxable: next.taxable,
      registrations: next.registrations,
      confirmation: next.confirmation,
      invoice_rounding: next.invoice_rounding,
      status: next.status,
      change: next.change,
      reason: next.reason,
      subject_key: taxSubjectKey(next.subject),
    })

    const checks = next.subject.type === "counterparty" && next.change.type !== "voided"

    return new TaxProfileEntity({
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      name: snapshot.name,
      subject: snapshot.subject,
      taxable: snapshot.taxable,
      registrations: snapshot.registrations,
      confirmation: snapshot.confirmation,
      invoiceRounding: snapshot.invoice_rounding,
      status: snapshot.status,
      change: snapshot.change,
      reason: snapshot.reason,
      subjectKey: snapshot.subject_key,
      checksCounterparty: checks,
    })
  }
}
