import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  type FixedAssetContent,
  FixedAssetChangeValue,
} from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { fixedAssetApprovalRules } from "@open-base/core/accounting/fixed-asset/lib/fixed-asset-approval-rules"
import {
  type FixedAssetJournalDraft,
  type FixedAssetJournalLine,
  depreciationLineRules,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation-line-rules"
import {
  type FixedAssetRule,
  FixedAssetRuleResolver,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import {
  type DepreciationLine,
  type DepreciationState,
  DepreciationCalculator,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import { SmallAssetCap } from "@open-base/core/accounting/fixed-asset/lib/depreciation/check-sme-cap"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

/** 除却と売却で記録した結果。除却の月までの償却、償却累計額、帳簿価額、売却の益と損、仕訳の下書き。 */
const disposalResultSchema = z.strictObject({
  catch_up: depreciationLineRules.schema.nullable(),
  accumulated_yen: FixedAssetChangeValue.yenSchema,
  book_value_yen: FixedAssetChangeValue.yenSchema,
  gain_yen: FixedAssetChangeValue.yenSchema,
  loss_yen: FixedAssetChangeValue.yenSchema,
  journal_entry: depreciationLineRules.fixedAssetJournalEntrySchema.nullable(),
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
      application_number: FixedAssetChangeValue.applicationNumberSchema.nullable(),
    })
    .nullable(),
  /** 今の内容に当てた規則の版。 */
  rule_version: z.string().min(1).max(100),
  /** 最後に残す帳簿価額。定額法と200%定率法は1円、それ以外は0円。 */
  residual_yen: z.number().int().min(0).max(1),
  disposal_result: disposalResultSchema.nullable(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const fixedAssetSnapshotSchema = FixedAssetChangeValue.fieldsSchema
  .extend(derivedSchema.shape)
  .refine(FixedAssetChangeValue.isWellFormed, "invalid fixed asset")
  .refine(
    (value) =>
      (value.disposal_result !== null) === (value.change.type === "disposed") &&
      (value.change.type !== "disposed" || value.status === value.disposal?.kind),
    "inconsistent fixed asset",
  )
export type FixedAssetSnapshot = z.infer<typeof fixedAssetSnapshotSchema>

const FINAL = new Set(["disposed", "sold", "withdrawn"])

const termsOf = (content: FixedAssetContent) => ({
  name: content.name,
  acquired_on: content.acquired_on,
  service_started_on: content.service_started_on,
  acquisition_cost_yen: content.acquisition_cost_yen,
  method: content.method,
  useful_life_years: content.useful_life_years,
  ...(content.non_core_lending ? { non_core_lending: true } : {}),
})

export type FixedAssetContext = Readonly<{
  accountId: string
  /** 承認の申請番号を持つ版で、直前の申請の版を本文にした承認。 */
  approval: ApprovedSubmission | null
  /** 承認の要る取得価額の基準。 */
  thresholdYen: number
  /** 最後に記録した償却。訂正と除却の版でユースケースが読む。 */
  last: DepreciationState | null
  /** 除却する事業年度に、特例で一度に損金にした取得価額の合計。 */
  smeUsedYen: number
  /** 仕訳の下書きを作るときの仕訳の識別子。仕訳の勘定科目を設定していなければ null。 */
  journalEntryId: string | null
}>

type Transition = Readonly<{ ok: boolean; content: FixedAssetContent }>

/** 版の変更が直前の版から足せるかと、規則を当てる内容。 */
function transitionOf(
  previous: FixedAssetSnapshot | null,
  next: FixedAssetChangeValue,
): Transition {
  const same = previous !== null && FixedAssetChangeValue.sameContent(previous, next)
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
            ? previous.correction !== null &&
              FixedAssetChangeValue.sameContent(previous.correction, next)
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
          sameJson(previous.disposal, next.disposal),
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

type Props = Readonly<{
  name: string
  category: string
  acquiredOn: string
  serviceStartedOn: string
  acquisitionCostYen: number
  method: "straight_line" | "declining_balance" | "lump_sum" | "immediate" | "immediate_sme"
  usefulLifeYears: number | null
  propertyTaxClass:
    | "structure"
    | "machinery"
    | "vessel"
    | "aircraft"
    | "vehicle"
    | "tools_furniture"
    | null
  organizationUnitId: string | null
  location: { municipality: string; detail: string | null }
  opening: {
    on: string
    accumulated_yen: number
    revised_base_yen: number | null
  } | null
  id: string
  expectedRevision: number
  correction: {
    name: string
    category: string
    acquired_on: string
    service_started_on: string
    acquisition_cost_yen: number
    method: "straight_line" | "declining_balance" | "lump_sum" | "immediate" | "immediate_sme"
    useful_life_years: number | null
    property_tax_class:
      | "structure"
      | "machinery"
      | "vessel"
      | "aircraft"
      | "vehicle"
      | "tools_furniture"
      | null
    organization_unit_id: string | null
    location: { municipality: string; detail: string | null }
    opening: { on: string; accumulated_yen: number; revised_base_yen: number | null } | null
    non_core_lending?: true | undefined
  } | null
  disposal: {
    kind: "disposed" | "sold"
    on: string
    fiscal_year: { starts_on: string; ends_on: string }
    proceeds_yen: number
    reason: string
  } | null
  change:
    | { type: "drafted" }
    | { type: "registered"; application_number: number | null }
    | { type: "correction_requested" }
    | { type: "corrected"; application_number: number | null }
    | { type: "disposal_requested" }
    | { type: "disposed"; application_number: number }
    | { type: "withdrawn" }
  reason: string
  status: "pending" | "withdrawn" | "disposed" | "sold" | "in_service"
  pending: "correct" | "register" | "dispose" | null
  requestedBy: string
  basis: { revision: number; application_number: number | null } | null
  ruleVersion: string
  residualYen: number
  disposalResult: {
    catch_up: {
      from_month: string
      to_month: string
      fiscal_year: { starts_on: string; ends_on: string }
      amount_yen: number
      accumulated_yen: number
      fy_accumulated_before_yen: number
      revised_base_yen: number | null
      elapsed_months: number | null
      book_after_yen: number
      cost_yen: number
    } | null
    accumulated_yen: number
    book_value_yen: number
    gain_yen: number
    loss_yen: number
    journal_entry: { id: string; revision: 1 } | null
  } | null
  nonCoreLending: true | undefined
  rule: FixedAssetRule
}>

/**
 * 固定資産の版。登録は下書きを何度でも直せ、承認の要る取得価額では直前の下書きの版を本文にした本人以外の承認で
 * 登録の版を足す。訂正は新しい版で、償却の計算が依る項目を変え承認が要るときは訂正の申請の版を足してから承認を
 * 受けて訂正の版を足す。償却を記録した後は取得日、供用の日、方法、期首の状態を変えない。除却と売却はいつも承認を
 * 受け、除却の月までの償却と売却の益と損を記録の版に固定する。除却、売却、登録の取り下げの後は版を足さない。
 */
export class FixedAssetEntity {
  readonly name
  readonly category
  readonly acquiredOn
  readonly serviceStartedOn
  readonly acquisitionCostYen
  readonly method
  readonly usefulLifeYears
  readonly propertyTaxClass
  readonly organizationUnitId
  readonly location
  readonly opening
  readonly id
  readonly expectedRevision
  readonly correction
  readonly disposal
  readonly change
  readonly reason
  readonly status
  readonly pending
  readonly requestedBy
  readonly basis
  readonly ruleVersion
  readonly residualYen
  readonly disposalResult
  readonly nonCoreLending
  readonly rule

  private constructor(props: Props) {
    this.name = props.name
    this.category = props.category
    this.acquiredOn = props.acquiredOn
    this.serviceStartedOn = props.serviceStartedOn
    this.acquisitionCostYen = props.acquisitionCostYen
    this.method = props.method
    this.usefulLifeYears = props.usefulLifeYears
    this.propertyTaxClass = props.propertyTaxClass
    this.organizationUnitId = props.organizationUnitId
    this.location = props.location
    this.opening = props.opening
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.correction = props.correction
    this.disposal = props.disposal
    this.change = props.change
    this.reason = props.reason
    this.status = props.status
    this.pending = props.pending
    this.requestedBy = props.requestedBy
    this.basis = props.basis
    this.ruleVersion = props.ruleVersion
    this.residualYen = props.residualYen
    this.disposalResult = props.disposalResult
    this.nonCoreLending = props.nonCoreLending
    this.rule = props.rule
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      name: this.name,
      category: this.category,
      acquired_on: this.acquiredOn,
      service_started_on: this.serviceStartedOn,
      acquisition_cost_yen: this.acquisitionCostYen,
      method: this.method,
      useful_life_years: this.usefulLifeYears,
      property_tax_class: this.propertyTaxClass,
      organization_unit_id: this.organizationUnitId,
      location: this.location,
      opening: this.opening,
      id: this.id,
      expected_revision: this.expectedRevision,
      correction: this.correction,
      disposal: this.disposal,
      change: this.change,
      reason: this.reason,
      status: this.status,
      pending: this.pending,
      requested_by: this.requestedBy,
      basis: this.basis,
      rule_version: this.ruleVersion,
      residual_yen: this.residualYen,
      disposal_result: this.disposalResult,
      ...(this.nonCoreLending === undefined ? {} : { non_core_lending: this.nonCoreLending }),
    }
  }

  /** 保存した版から利用者が送った版を取り出す。再送の比較に使う。 */
  static commandOf(snapshot: FixedAssetSnapshot): Readonly<FixedAssetChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return FixedAssetChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 申請の版を承認に回す本文。申請の版でなければ無い。 */
  static approvalPayloadOf(snapshot: FixedAssetSnapshot) {
    if (snapshot.pending === null) {
      return null
    }

    if (snapshot.pending === "register") {
      return fixedAssetApprovalRules.payload("register", snapshot, termsOf(snapshot))
    }

    if (snapshot.pending === "correct" && snapshot.correction) {
      return fixedAssetApprovalRules.payload("correct", snapshot, termsOf(snapshot.correction))
    }

    const disposal = snapshot.disposal

    if (!disposal) {
      return null
    }

    return fixedAssetApprovalRules.payload("dispose", snapshot, {
      name: snapshot.name,
      acquisition_cost_yen: snapshot.acquisition_cost_yen,
      kind: disposal.kind,
      on: disposal.on,
      proceeds_yen: disposal.proceeds_yen,
    })
  }

  /**
   * 承認が要るか。登録は取得価額が基準以上、訂正は償却の計算が依る項目を変え、前か後の取得価額が基準以上の
   * とき、除却と売却はいつも要る。基準は入口が設定から渡し、未設定は0円（すべて承認）とする。
   */
  private static requiresApproval(
    type: FixedAssetChangeValue["change"]["type"],
    previous: FixedAssetContent | null,
    next: FixedAssetContent,
    thresholdYen: number,
  ) {
    if (type === "disposed" || type === "disposal_requested") {
      return true
    }

    if (type === "registered" || type === "drafted") {
      return next.acquisition_cost_yen >= thresholdYen
    }

    if (type === "corrected" || type === "correction_requested") {
      return (
        previous !== null &&
        FixedAssetChangeValue.differs(previous, next, FixedAssetChangeValue.BASIS_KEYS) &&
        Math.max(previous.acquisition_cost_yen, next.acquisition_cost_yen) >= thresholdYen
      )
    }

    return false
  }

  /** 除却と売却の仕訳の下書きの行。正の額の行だけを返し、行が無ければ下書きを作らない。 */
  private static disposalJournalLinesOf(
    snapshot: Pick<
      FixedAssetSnapshot,
      "method" | "acquisition_cost_yen" | "disposal" | "disposal_result"
    >,
  ): FixedAssetJournalLine[] {
    const result = snapshot.disposal_result
    const disposal = snapshot.disposal

    if (!result || !disposal) {
      return []
    }

    if (snapshot.method === "lump_sum") {
      return depreciationLineRules.journalLinesOf([
        { role: "proceeds", side: "debit", amount_yen: disposal.proceeds_yen },
        { role: "gain", side: "credit", amount_yen: result.gain_yen },
      ])
    }

    const catchUp = result.catch_up?.amount_yen ?? 0

    return depreciationLineRules.journalLinesOf([
      { role: "depreciation", side: "debit", amount_yen: catchUp },
      { role: "accumulated", side: "debit", amount_yen: result.accumulated_yen - catchUp },
      { role: "proceeds", side: "debit", amount_yen: disposal.proceeds_yen },
      { role: "loss", side: "debit", amount_yen: result.loss_yen },
      { role: "asset", side: "credit", amount_yen: snapshot.acquisition_cost_yen },
      { role: "gain", side: "credit", amount_yen: result.gain_yen },
    ])
  }

  /** 除却と売却の記録の版から起こす仕訳の下書き。下書きを結んでいなければ null。 */
  static disposalJournalDraftOf(snapshot: FixedAssetSnapshot): FixedAssetJournalDraft | null {
    const entry = snapshot.disposal_result?.journal_entry
    const disposal = snapshot.disposal

    if (!entry || !disposal) {
      return null
    }

    return {
      entry_id: entry.id,
      entry_date: disposal.on,
      description: `${snapshot.name}の${disposal.kind === "sold" ? "売却" : "除却"}`.slice(0, 200),
      lines: FixedAssetEntity.disposalJournalLinesOf(snapshot),
      source: {
        context: "fixed_asset_disposal",
        record_id: snapshot.id,
        revision: snapshot.expected_revision + 1,
      },
      reason: "固定資産の除却と売却の記録から起こした下書き",
    }
  }

  static change(
    previous: FixedAssetSnapshot | null,
    input: FixedAssetChangeValue,
    context: FixedAssetContext,
  ): FixedAssetEntity | ConflictError {
    const next = new FixedAssetChangeValue(input)

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("fixed_asset_revision_conflict")
    }

    if (previous && previous.id !== next.id) {
      return new ConflictError("invalid_fixed_asset_transition")
    }

    if (previous && FINAL.has(previous.status)) {
      return new ConflictError("fixed_asset_closed")
    }

    const type = next.change.type
    const transition = transitionOf(previous, next)

    if (!transition.ok) {
      return new ConflictError("invalid_fixed_asset_transition")
    }

    if (
      (type === "correction_requested" || (type === "corrected" && previous?.pending === null)) &&
      previous &&
      FixedAssetChangeValue.sameContent(previous, transition.content)
    ) {
      return new ConflictError("fixed_asset_unchanged")
    }

    if (
      (type === "correction_requested" || type === "corrected") &&
      previous &&
      context.last !== null &&
      FixedAssetChangeValue.differs(
        previous,
        transition.content,
        FixedAssetChangeValue.FIXED_AFTER_DEPRECIATION_KEYS,
      )
    ) {
      return new ConflictError("fixed_asset_basis_fixed")
    }

    const rule = FixedAssetRuleResolver.resolveFixedAssetRule(transition.content)

    if (rule instanceof ApplicationError) {
      return rule
    }

    const approval = FixedAssetEntity.approve(previous, next, context)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const disposal = FixedAssetEntity.dispose(next, rule, context)

    if (disposal instanceof ApplicationError) {
      return disposal
    }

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
      name: next.name,
      category: next.category,
      acquired_on: next.acquired_on,
      service_started_on: next.service_started_on,
      acquisition_cost_yen: next.acquisition_cost_yen,
      method: next.method,
      useful_life_years: next.useful_life_years,
      property_tax_class: next.property_tax_class,
      organization_unit_id: next.organization_unit_id,
      location: next.location,
      opening: next.opening,
      id: next.id,
      expected_revision: next.expected_revision,
      correction: next.correction,
      disposal: next.disposal,
      change: next.change,
      reason: next.reason,
      ...(next.non_core_lending === undefined ? {} : { non_core_lending: next.non_core_lending }),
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

    return new FixedAssetEntity({
      name: snapshot.name,
      category: snapshot.category,
      acquiredOn: snapshot.acquired_on,
      serviceStartedOn: snapshot.service_started_on,
      acquisitionCostYen: snapshot.acquisition_cost_yen,
      method: snapshot.method,
      usefulLifeYears: snapshot.useful_life_years,
      propertyTaxClass: snapshot.property_tax_class,
      organizationUnitId: snapshot.organization_unit_id,
      location: snapshot.location,
      opening: snapshot.opening,
      id: snapshot.id,
      expectedRevision: snapshot.expected_revision,
      correction: snapshot.correction,
      disposal: snapshot.disposal,
      change: snapshot.change,
      reason: snapshot.reason,
      status: snapshot.status,
      pending: snapshot.pending,
      requestedBy: snapshot.requested_by,
      basis: snapshot.basis,
      ruleVersion: snapshot.rule_version,
      residualYen: snapshot.residual_yen,
      disposalResult: snapshot.disposal_result,
      nonCoreLending: snapshot.non_core_lending,
      rule: effective
        ? (FixedAssetRuleResolver.resolveFixedAssetRule(effective) as FixedAssetRule)
        : rule,
    })
  }

  /** 承認の要る版で、直前の申請の版を本文にした承認を確かめる。要らなければ null。 */
  private static approve(
    previous: FixedAssetSnapshot | null,
    next: FixedAssetChangeValue,
    context: FixedAssetContext,
  ) {
    const change = next.change

    if (change.type !== "registered" && change.type !== "corrected" && change.type !== "disposed") {
      return null
    }

    const number = change.application_number
    const before = change.type === "registered" ? null : previous
    const target = change.type === "corrected" && previous?.correction ? previous.correction : next

    const required = FixedAssetEntity.requiresApproval(
      change.type,
      before,
      target,
      context.thresholdYen,
    )

    if (number === null) {
      return required ? new ConflictError("fixed_asset_approval_required") : null
    }

    const payload = previous && FixedAssetEntity.approvalPayloadOf(previous)

    if (!payload || !context.approval?.matches(number, payload)) {
      return new ConflictError("fixed_asset_approval_invalid")
    }

    return number
  }

  /**
   * 除却と売却の結果。一括償却資産は除却しても3年の損金の算入を続けるので償却を締めず、売却額を益にする。
   * それ以外は除却の月まで償却し、帳簿価額と売却額の差を益か損にする。
   */
  private static dispose(
    next: FixedAssetChangeValue,
    rule: FixedAssetRule,
    context: FixedAssetContext,
  ) {
    const disposal = next.disposal

    if (next.change.type !== "disposed" || !disposal) {
      return null
    }

    const last = context.last
    const cost = next.acquisition_cost_yen
    const opening = next.opening?.accumulated_yen ?? 0
    const month = fixedAssetMonthRules.monthOf(disposal.on)

    if (last && last.to_month > month) {
      return new ConflictError("fixed_asset_disposal_before_depreciation")
    }

    let catchUp: DepreciationLine | null = null

    if (next.method !== "lump_sum") {
      const line = DepreciationCalculator.computeDepreciation({
        content: next,
        rule,
        last,
        fiscalYear: disposal.fiscal_year,
        through: month,
      })

      if (line instanceof ApplicationError) {
        return line
      }

      catchUp = line

      if (next.method === "immediate_sme" && line && line.amount_yen > 0) {
        const cap = SmallAssetCap.checkSmeCap(
          rule,
          disposal.fiscal_year,
          context.smeUsedYen,
          line.amount_yen,
        )

        if (cap) {
          return cap
        }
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

    const lines = FixedAssetEntity.disposalJournalLinesOf({
      acquisition_cost_yen: next.acquisition_cost_yen,
      method: next.method,
      disposal: next.disposal,
      disposal_result: result,
    })

    return {
      ...result,
      journal_entry:
        context.journalEntryId && lines.length > 0
          ? { id: context.journalEntryId, revision: 1 as const }
          : null,
    }
  }
}
