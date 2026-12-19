import { z } from "zod"
import {
  isConsistentTaxProfile,
  taxProfileCommandSchema,
  taxProfileFieldsSchema,
  type TaxProfileCommand,
  type TaxRegistration,
} from "@open-base/core/accounting/tax/domain/tax-profile-command"

export const taxProfileSnapshotSchema = taxProfileFieldsSchema
  .extend({ subject_key: z.string().regex(/^(?:self|counterparty:[0-9a-f-]{36})$/) })
  .refine(isConsistentTaxProfile, "inconsistent tax profile")
export type TaxProfileSnapshot = TaxProfileCommand & { subject_key: string }
export type TaxProfileFailure =
  | "tax_profile_revision_conflict"
  | "tax_profile_voided"
  | "invalid_tax_profile_transition"

/** 自社か取引先かを一つの文字列にする。同じ相手の有効な登録情報は一つに限る。 */
export function taxSubjectKey(subject: TaxProfileCommand["subject"]) {
  return subject.type === "self" ? "self" : `counterparty:${subject.counterparty_id}`
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

/**
 * 変更の版では、終わった登録の期間を書き換えない。最後の期間には効力を失う日だけを足せ、
 * 新しい期間は後ろに足す。過去の期間を直すのは訂正の版に限る。
 */
function keepsHistory(previous: readonly TaxRegistration[], next: readonly TaxRegistration[]) {
  const last = previous.at(-1)
  if (!last) return true
  const kept = next[previous.length - 1]
  return (
    same(previous.slice(0, -1), next.slice(0, previous.length - 1)) &&
    kept !== undefined &&
    kept.number === last.number &&
    kept.effective_on === last.effective_on &&
    (last.expires_on === null || kept.expires_on === last.expires_on)
  )
}

/** 取消の版は、取り消す前の内容を変えない。 */
function keepsContent(previous: TaxProfileSnapshot, next: TaxProfileCommand) {
  const { subject_key: _key, ...stored } = previous
  const omit = ({
    expected_revision: _r,
    status: _s,
    change: _c,
    reason: _x,
    ...rest
  }: TaxProfileCommand) => rest
  return same(omit(stored), omit(next))
}

function allowsTransition(previous: TaxProfileSnapshot, next: TaxProfileCommand) {
  if (taxSubjectKey(next.subject) !== previous.subject_key) return false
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

/**
 * 消費税の登録情報の版。登録した版は変えず、変更、訂正、取消を新しい版として足す。
 * 取引先の登録情報は、取消を除き、取引先の版と名称を保存と同じバッチで確かめる。
 */
export class TaxProfileEntity {
  private constructor(
    readonly snapshot: Readonly<TaxProfileSnapshot>,
    readonly checksCounterparty: boolean,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: TaxProfileSnapshot | null,
    input: TaxProfileCommand,
  ): TaxProfileEntity | TaxProfileFailure {
    const next = taxProfileCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "tax_profile_revision_conflict"
    if (previous?.status === "voided") return "tax_profile_voided"
    if (previous && previous.id !== next.id) return "invalid_tax_profile_transition"
    const allowed = previous ? allowsTransition(previous, next) : next.change.type === "registered"
    if (!allowed) return "invalid_tax_profile_transition"
    const snapshot = taxProfileSnapshotSchema.parse({
      ...next,
      subject_key: taxSubjectKey(next.subject),
    })
    const checks = next.subject.type === "counterparty" && next.change.type !== "voided"
    return new TaxProfileEntity(snapshot, checks)
  }
}
