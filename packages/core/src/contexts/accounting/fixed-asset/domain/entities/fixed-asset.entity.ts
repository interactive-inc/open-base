import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  BASIS_KEYS,
  FIXED_AFTER_DEPRECIATION_KEYS,
  differs,
  fixedAssetApplicationNumberSchema,
  fixedAssetCommandSchema,
  fixedAssetFieldsSchema,
  fixedAssetYenSchema,
  isWellFormedFixedAsset,
  sameContent,
  type FixedAssetCommand,
  type FixedAssetContent,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import { fixedAssetApprovalPayload } from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-approval"
import {
  depreciationLineSchema,
  fixedAssetJournalEntrySchema,
  journalLinesOf,
  type FixedAssetJournalDraft,
  type FixedAssetJournalLine,
} from "@open-base/core/accounting/fixed-asset/domain/schemas/depreciation-line.schema"
import {
  resolveFixedAssetRule,
  type FixedAssetRule,
  type FixedAssetRuleFailure,
} from "@open-base/core/accounting/fixed-asset/domain/policies/resolve-fixed-asset-rule.policy"
import {
  computeDepreciation,
  type DepreciationFailure,
  type DepreciationLine,
  type DepreciationState,
} from "@open-base/core/accounting/fixed-asset/domain/policies/compute-depreciation.policy"
import { checkSmeCap } from "@open-base/core/accounting/fixed-asset/domain/policies/check-sme-cap.policy"
import { monthOf } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

/** 除却と売却で記録した結果。除却の月までの償却、償却累計額、帳簿価額、売却の益と損、仕訳の下書き。 */
const disposalResultSchema = z.strictObject({
  catch_up: depreciationLineSchema.nullable(),
  accumulated_yen: fixedAssetYenSchema,
  book_value_yen: fixedAssetYenSchema,
  gain_yen: fixedAssetYenSchema,
  loss_yen: fixedAssetYenSchema,
  journal_entry: fixedAssetJournalEntrySchema.nullable(),
})

const derivedSchema = z.strictObject({
  status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]),
  /** 承認を待つ申請。 */
  pending: z.enum(["register", "correct", "dispose"]).nullable(),
  /** 最後に申請か直接の記録をした人のアカウント。承認は、この人以外の判断を求める。 */
  requested_by: z.uuid(),
  /** 今の内容を有効にした版と、その承認の申請番号。承認の要らなかった版は null。 */
  basis: z
    .strictObject({
      revision: z.number().int().positive(),
      application_number: fixedAssetApplicationNumberSchema.nullable(),
    })
    .nullable(),
  /** 今の内容に当てた規則の版。 */
  rule_version: z.string().min(1).max(100),
  /** 最後に残す帳簿価額。定額法と200%定率法は1円、それ以外は0円。 */
  residual_yen: z.number().int().min(0).max(1),
  disposal_result: disposalResultSchema.nullable(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const fixedAssetSnapshotSchema = fixedAssetFieldsSchema
  .extend(derivedSchema.shape)
  .refine(isWellFormedFixedAsset, "invalid fixed asset")
  .refine(
    (value) =>
      (value.disposal_result !== null) === (value.change.type === "disposed") &&
      (value.change.type !== "disposed" || value.status === value.disposal?.kind),
    "inconsistent fixed asset",
  )
export type FixedAssetSnapshot = z.infer<typeof fixedAssetSnapshotSchema>

export type FixedAssetFailure =
  | "fixed_asset_revision_conflict"
  | "invalid_fixed_asset_transition"
  | "fixed_asset_closed"
  | "fixed_asset_unchanged"
  | "fixed_asset_approval_required"
  | "fixed_asset_approval_invalid"
  | "fixed_asset_basis_fixed"
  | "fixed_asset_disposal_before_depreciation"
  | "fixed_asset_sme_cap_exceeded"
  | FixedAssetRuleFailure
  | DepreciationFailure

const FINAL = new Set(["disposed", "sold", "withdrawn"])

/** 保存した版から利用者が送った版を取り出す。再送の比較に使う。 */
export function fixedAssetCommandOf(snapshot: FixedAssetSnapshot): FixedAssetCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return fixedAssetCommandSchema.parse(Object.fromEntries(entries))
}

const termsOf = (content: FixedAssetContent) => ({
  name: content.name,
  acquired_on: content.acquired_on,
  service_started_on: content.service_started_on,
  acquisition_cost_yen: content.acquisition_cost_yen,
  method: content.method,
  useful_life_years: content.useful_life_years,
  ...(content.non_core_lending ? { non_core_lending: true } : {}),
})

/** 申請の版を承認に回す本文。申請の版でなければ無い。 */
export function fixedAssetApprovalPayloadOf(snapshot: FixedAssetSnapshot) {
  if (snapshot.pending === null) return null
  if (snapshot.pending === "register")
    return fixedAssetApprovalPayload("register", snapshot, termsOf(snapshot))
  if (snapshot.pending === "correct" && snapshot.correction)
    return fixedAssetApprovalPayload("correct", snapshot, termsOf(snapshot.correction))
  const disposal = snapshot.disposal
  if (!disposal) return null
  return fixedAssetApprovalPayload("dispose", snapshot, {
    name: snapshot.name,
    acquisition_cost_yen: snapshot.acquisition_cost_yen,
    kind: disposal.kind,
    on: disposal.on,
    proceeds_yen: disposal.proceeds_yen,
  })
}

/** 規則を当てた内容。登録、訂正、訂正の申請の版で当て直す。 */
export function ruleOf(content: FixedAssetContent) {
  return resolveFixedAssetRule(content)
}

/**
 * 承認が要るか。登録は取得価額が基準以上、訂正は償却の計算が依る項目を変え、前か後の取得価額が基準以上の
 * とき、除却と売却はいつも要る。基準は合成側が設定から渡し、未設定は0円（すべて承認）とする。
 */
export function requiresFixedAssetApproval(
  type: FixedAssetCommand["change"]["type"],
  previous: FixedAssetContent | null,
  next: FixedAssetContent,
  thresholdYen: number,
) {
  if (type === "disposed" || type === "disposal_requested") return true
  if (type === "registered" || type === "drafted") return next.acquisition_cost_yen >= thresholdYen
  if (type === "corrected" || type === "correction_requested")
    return (
      previous !== null &&
      differs(previous, next, BASIS_KEYS) &&
      Math.max(previous.acquisition_cost_yen, next.acquisition_cost_yen) >= thresholdYen
    )
  return false
}

/** 除却と売却の仕訳の下書きの行。正の額の行だけを返し、行が無ければ下書きを作らない。 */
export function disposalJournalLines(
  snapshot: Pick<
    FixedAssetSnapshot,
    "method" | "acquisition_cost_yen" | "disposal" | "disposal_result"
  >,
): FixedAssetJournalLine[] {
  const result = snapshot.disposal_result
  const disposal = snapshot.disposal
  if (!result || !disposal) return []
  if (snapshot.method === "lump_sum")
    return journalLinesOf([
      { role: "proceeds", side: "debit", amount_yen: disposal.proceeds_yen },
      { role: "gain", side: "credit", amount_yen: result.gain_yen },
    ])
  const catchUp = result.catch_up?.amount_yen ?? 0
  return journalLinesOf([
    { role: "depreciation", side: "debit", amount_yen: catchUp },
    { role: "accumulated", side: "debit", amount_yen: result.accumulated_yen - catchUp },
    { role: "proceeds", side: "debit", amount_yen: disposal.proceeds_yen },
    { role: "loss", side: "debit", amount_yen: result.loss_yen },
    { role: "asset", side: "credit", amount_yen: snapshot.acquisition_cost_yen },
    { role: "gain", side: "credit", amount_yen: result.gain_yen },
  ])
}

/** 除却と売却の記録の版から起こす仕訳の下書き。下書きを結んでいなければ null。 */
export function disposalJournalDraft(snapshot: FixedAssetSnapshot): FixedAssetJournalDraft | null {
  const entry = snapshot.disposal_result?.journal_entry
  const disposal = snapshot.disposal
  if (!entry || !disposal) return null
  return {
    entry_id: entry.id,
    entry_date: disposal.on,
    description: `${snapshot.name}の${disposal.kind === "sold" ? "売却" : "除却"}`.slice(0, 200),
    lines: disposalJournalLines(snapshot),
    source: {
      context: "fixed_asset_disposal",
      record_id: snapshot.id,
      revision: snapshot.expected_revision + 1,
    },
    reason: "固定資産の除却と売却の記録から起こした下書き",
  }
}

export type FixedAssetContext = Readonly<{
  accountId: string
  /** 承認の申請番号を持つ版で、直前の申請の版を本文にした承認。 */
  approval: ApprovedSubmission | null
  /** 承認の要る取得価額の基準。 */
  thresholdYen: number
  /** 最後に記録した償却。訂正と除却の版で合成側が読む。 */
  last: DepreciationState | null
  /** 除却する事業年度に、特例で一度に損金にした取得価額の合計。 */
  smeUsedYen: number
  /** 仕訳の下書きを作るときの仕訳の識別子。仕訳の勘定科目を設定していなければ null。 */
  journalEntryId: string | null
}>

type Transition = Readonly<{ ok: boolean; content: FixedAssetContent }>

/** 版の変更が直前の版から足せるかと、規則を当てる内容。 */
function transitionOf(previous: FixedAssetSnapshot | null, next: FixedAssetCommand): Transition {
  const same = previous !== null && sameContent(previous, next)
  const inService = previous?.status === "in_service"
  const idle = inService && previous.pending === null
  switch (next.change.type) {
    case "drafted":
      return { ok: previous === null || previous.status === "pending", content: next }
    case "registered":
      return { ok: previous === null || (previous.status === "pending" && same), content: next }
    case "correction_requested":
      return { ok: idle && same, content: next.correction ?? next }
    case "corrected":
      return {
        ok:
          inService &&
          (previous.pending === "correct"
            ? previous.correction !== null && sameContent(previous.correction, next)
            : previous.pending === null),
        content: next,
      }
    case "disposal_requested":
      return { ok: idle && same, content: next }
    case "disposed":
      return {
        ok:
          inService &&
          previous.pending === "dispose" &&
          same &&
          JSON.stringify(previous.disposal) === JSON.stringify(next.disposal),
        content: next,
      }
    case "withdrawn":
      return { ok: previous !== null && previous.pending !== null && same, content: next }
  }
}

const PENDING_OF = {
  drafted: "register",
  correction_requested: "correct",
  disposal_requested: "dispose",
} as const
const REQUESTS = new Set(["drafted", "correction_requested", "disposal_requested"])

/**
 * 固定資産の版。登録は下書きを何度でも直せ、承認の要る取得価額では直前の下書きの版を本文にした本人以外の承認で
 * 登録の版を足す。訂正は新しい版で、償却の計算が依る項目を変え承認が要るときは訂正の申請の版を足してから承認を
 * 受けて訂正の版を足す。償却を記録した後は取得日、供用の日、方法、期首の状態を変えない。除却と売却はいつも承認を
 * 受け、除却の月までの償却と売却の益と損を記録の版に固定する。除却、売却、登録の取り下げの後は版を足さない。
 */
export class FixedAssetEntity {
  private constructor(
    readonly snapshot: Readonly<FixedAssetSnapshot>,
    readonly rule: FixedAssetRule,
  ) {
    Object.freeze(this)
  }

  static change(
    previous: FixedAssetSnapshot | null,
    input: FixedAssetCommand,
    context: FixedAssetContext,
  ): FixedAssetEntity | FixedAssetFailure {
    const next = fixedAssetCommandSchema.parse(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "fixed_asset_revision_conflict"
    if (previous && previous.id !== next.id) return "invalid_fixed_asset_transition"
    if (previous && FINAL.has(previous.status)) return "fixed_asset_closed"
    const { type } = next.change
    const transition = transitionOf(previous, next)
    if (!transition.ok) return "invalid_fixed_asset_transition"
    if (
      (type === "correction_requested" || (type === "corrected" && previous?.pending === null)) &&
      previous &&
      sameContent(previous, transition.content)
    )
      return "fixed_asset_unchanged"
    if (
      (type === "correction_requested" || type === "corrected") &&
      previous &&
      context.last !== null &&
      differs(previous, transition.content, FIXED_AFTER_DEPRECIATION_KEYS)
    )
      return "fixed_asset_basis_fixed"
    const rule = ruleOf(transition.content)
    if (typeof rule === "string") return rule
    const approval = FixedAssetEntity.approve(previous, next, context)
    if (typeof approval === "string") return approval
    const disposal = FixedAssetEntity.dispose(next, rule, context)
    if (typeof disposal === "string") return disposal
    const effective = previous?.status === "in_service" && type !== "corrected" ? previous : null
    const status =
      type === "drafted"
        ? "pending"
        : type === "disposed"
          ? (next.disposal?.kind ?? "disposed")
          : type === "withdrawn" && previous?.pending === "register"
            ? "withdrawn"
            : "in_service"
    const basis =
      type === "registered" || type === "corrected"
        ? {
            revision: next.expected_revision + 1,
            application_number: next.change.application_number,
          }
        : (previous?.basis ?? null)
    const snapshot = fixedAssetSnapshotSchema.parse({
      ...next,
      status,
      pending: type in PENDING_OF ? PENDING_OF[type as keyof typeof PENDING_OF] : null,
      requested_by:
        REQUESTS.has(type) || (approval === null && type !== "withdrawn")
          ? context.accountId
          : previous?.requested_by,
      basis,
      rule_version: effective ? effective.rule_version : rule.version,
      residual_yen: effective ? effective.residual_yen : rule.residual_yen,
      disposal_result: disposal,
    })
    return new FixedAssetEntity(snapshot, effective ? (ruleOf(effective) as FixedAssetRule) : rule)
  }

  /** 承認の要る版で、直前の申請の版を本文にした承認を確かめる。要らなければ null。 */
  private static approve(
    previous: FixedAssetSnapshot | null,
    next: FixedAssetCommand,
    context: FixedAssetContext,
  ) {
    const { change } = next
    if (change.type !== "registered" && change.type !== "corrected" && change.type !== "disposed")
      return null
    const number = change.application_number
    const before = change.type === "registered" ? null : previous
    const target = change.type === "corrected" && previous?.correction ? previous.correction : next
    const required = requiresFixedAssetApproval(change.type, before, target, context.thresholdYen)
    if (number === null) return required ? ("fixed_asset_approval_required" as const) : null
    const payload = previous && fixedAssetApprovalPayloadOf(previous)
    if (!payload || !context.approval?.matches(number, payload))
      return "fixed_asset_approval_invalid" as const
    return number
  }

  /**
   * 除却と売却の結果。一括償却資産は除却しても3年の損金の算入を続けるので償却を締めず、売却額を益にする。
   * それ以外は除却の月まで償却し、帳簿価額と売却額の差を益か損にする。
   */
  private static dispose(
    next: FixedAssetCommand,
    rule: FixedAssetRule,
    context: FixedAssetContext,
  ) {
    const disposal = next.disposal
    if (next.change.type !== "disposed" || !disposal) return null
    const { last } = context
    const cost = next.acquisition_cost_yen
    const opening = next.opening?.accumulated_yen ?? 0
    const month = monthOf(disposal.on)
    if (last && last.to_month > month) return "fixed_asset_disposal_before_depreciation" as const
    let catchUp: DepreciationLine | null = null
    if (next.method !== "lump_sum") {
      const line = computeDepreciation({
        content: next,
        rule,
        last,
        fiscalYear: disposal.fiscal_year,
        through: month,
      })
      if (typeof line === "string") return line
      catchUp = line
      if (next.method === "immediate_sme" && line && line.amount_yen > 0) {
        const cap = checkSmeCap(rule, disposal.fiscal_year, context.smeUsedYen, line.amount_yen)
        if (cap) return cap
      }
    }
    const accumulated = catchUp?.accumulated_yen ?? last?.accumulated_yen ?? opening
    const book = cost - accumulated
    const lump = next.method === "lump_sum"
    const gain = lump ? disposal.proceeds_yen : Math.max(0, disposal.proceeds_yen - book)
    const loss = lump ? 0 : Math.max(0, book - disposal.proceeds_yen)
    const result = {
      catch_up: catchUp,
      accumulated_yen: accumulated,
      book_value_yen: book,
      gain_yen: gain,
      loss_yen: loss,
      journal_entry: null,
    }
    const lines = disposalJournalLines({ ...next, disposal_result: result })
    return {
      ...result,
      journal_entry:
        context.journalEntryId && lines.length > 0
          ? { id: context.journalEntryId, revision: 1 as const }
          : null,
    }
  }
}
