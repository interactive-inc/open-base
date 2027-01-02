import { SmallAssetRuleVersionValue } from "@open-base/core/accounting/fixed-asset/domain/values/small-asset-rule-version.value"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { sameJson } from "@open-base/core/lib/utils"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { DepreciableAssetValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciable-asset.value"
import type { DepreciationLineValue } from "@open-base/core/accounting/fixed-asset/domain/values/depreciation-line.value"
import type { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import type { FixedAssetContentValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-content.value"
import { FixedAssetMonthValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import { FixedAssetYearValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-year.value"

/** 版を足すときに、固定資産の版の外から読んで確かめるもの。 */
type References = Readonly<{
  accountId: string
  /** 承認の申請番号を持つ版で、直前の申請の版を本文にした承認。 */
  approval: ApprovedSubmission | null
  /** 承認の要る取得価額の基準。入口が設定から渡し、未設定は0円（すべて承認）とする。 */
  thresholdYen: number
  /** 最後に記録した償却。訂正と除却の版でユースケースが読む。 */
  last: DepreciationLineValue | null
  /** 除却する事業年度に、特例で一度に損金にした取得価額の合計。 */
  smeUsedYen: number
  /** 仕訳の下書きを作るときの仕訳の識別子。仕訳の勘定科目を設定していなければ null。 */
  journalEntryId: string | null
}>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: FixedAssetChangeValue
  status: "pending" | "in_service" | "disposed" | "sold" | "withdrawn"
  /** 承認を待つ申請。 */
  pending: "register" | "correct" | "dispose" | null
  /** 最後に申請か直接の記録をした人のアカウント。承認は、この人以外の判断を求める。 */
  requestedBy: string
  /** 今の内容を有効にした版と、その承認の申請番号。承認の要らなかった版は null。 */
  basis: Readonly<{ revision: number; application_number: number | null }> | null
  /** 今の内容に当てた規則の版。 */
  ruleVersion: string
  /** 最後に残す帳簿価額。定額法と200%定率法は1円、それ以外は0円。 */
  residualYen: number
  /** 除却の月までの償却、償却累計額、帳簿価額、売却の益と損、仕訳の下書き。除却と売却の記録の版だけが持つ。 */
  disposalResult: Readonly<{
    catch_up: DepreciationLineValue | null
    accumulated_yen: number
    book_value_yen: number
    gain_yen: number
    loss_yen: number
    journal_entry: Readonly<{ id: string; revision: 1 }> | null
  }> | null
  /** この版の除却で特例の損金を足すときの、足す額と事業年度の上限。保存した版を読んだときは null。 */
  smeCap: Readonly<{ addingYen: number; capYen: number }> | null
}>

/**
 * 固定資産の版。登録は下書きを何度でも直せ、承認の要る取得価額では直前の下書きの版を本文にした本人以外の承認で
 * 登録の版を足す。訂正は新しい版で、償却の計算が依る項目を変え承認が要るときは訂正の申請の版を足してから承認を
 * 受けて訂正の版を足す。償却を記録した後は取得日、供用の日、方法、期首の状態を変えず、取得価額を償却累計額に
 * 備忘価額を足した額より低くしない。除却と売却はいつも承認を受け、除却の月までの償却と売却の益と損を記録の版に
 * 固定する。除却、売却、登録の取り下げの後は版を足さない。
 */
export class FixedAssetEntity {
  readonly version
  readonly status
  readonly pending
  readonly requestedBy
  readonly basis
  readonly ruleVersion
  readonly residualYen
  readonly disposalResult
  readonly smeCap

  constructor(props: Props) {
    if (props.disposalResult && !FixedAssetEntity.isSettled(props.disposalResult)) {
      throw new Error("invalid fixed asset disposal")
    }

    this.version = props.version
    this.status = props.status
    this.pending = props.pending
    this.requestedBy = props.requestedBy
    this.basis = props.basis
    this.ruleVersion = props.ruleVersion
    this.residualYen = props.residualYen
    this.disposalResult = props.disposalResult
    this.smeCap = props.smeCap
    Object.freeze(this)
  }

  /** 最初の版。登録の下書きか、承認の要らない登録。 */
  static open(command: FixedAssetChangeValue, context: References) {
    if (command.expected_revision !== 0) {
      return new ConflictError("fixed_asset_revision_conflict")
    }

    if (command.change.type !== "drafted" && command.change.type !== "registered") {
      return new ConflictError("invalid_fixed_asset_transition")
    }

    const depreciable = DepreciableAssetValue.of(command.content)

    if (depreciable instanceof ApplicationError) {
      return depreciable
    }

    if (command.change.type === "registered" && command.change.application_number !== null) {
      return new ConflictError("fixed_asset_approval_invalid")
    }

    if (
      command.change.type === "registered" &&
      command.acquisition_cost_yen >= context.thresholdYen
    ) {
      return new ConflictError("fixed_asset_approval_required")
    }

    const drafted = command.change.type === "drafted"

    return new FixedAssetEntity({
      version: command,
      status: drafted ? "pending" : "in_service",
      pending: drafted ? "register" : null,
      requestedBy: context.accountId,
      basis: drafted ? null : { revision: 1, application_number: null },
      ruleVersion: depreciable.rule.version,
      residualYen: depreciable.rule.residual_yen,
      disposalResult: null,
      smeCap: null,
    })
  }

  get id() {
    return this.version.id
  }

  get ruleReview() {
    if (this.version.method !== "immediate" && this.version.method !== "lump_sum") {
      return null
    }

    if (
      SmallAssetRuleVersionValue.needsFiscalYear(this.version.acquired_on) &&
      !this.version.acquisition_fiscal_year
    ) {
      return "acquisition_fiscal_year_required"
    }

    return SmallAssetRuleVersionValue.on(this.version.acquired_on)?.confirmed
      ? null
      : "historical_rule_unconfirmed"
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /**
   * 承認の申請の本文。登録（register）、訂正（correct）、除却と売却（dispose）を判断する。申請の版でなければ
   * null。版は追記だけで変えないため、資産の識別子と申請の版で承認する内容が一つに決まる。
   * `fixed_asset_terms` は判断の画面に出す要約。
   */
  get approvalPayload() {
    const terms = this.pendingTerms

    return (
      terms && {
        fixed_asset_action: this.pending ?? "register",
        fixed_asset_record_id: this.id,
        fixed_asset_record_revision: this.revision,
        fixed_asset_terms: JSON.stringify(terms),
      }
    )
  }

  /** 償却を記録できるか。一括償却資産は、除却しても3年の損金の算入を続ける。 */
  get isDepreciating() {
    return (
      this.status === "in_service" ||
      (this.version.method === "lump_sum" && (this.status === "disposed" || this.status === "sold"))
    )
  }

  /** 次の版。 */
  change(command: FixedAssetChangeValue, context: References) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("fixed_asset_revision_conflict")
    }

    if (command.id !== this.id) {
      return new ConflictError("invalid_fixed_asset_transition")
    }

    if (this.status !== "pending" && this.status !== "in_service") {
      return new ConflictError("fixed_asset_closed")
    }

    if (!this.allows(command)) {
      return new ConflictError("invalid_fixed_asset_transition")
    }

    const content =
      command.change.type === "correction_requested"
        ? (command.correctedContent ?? command.content)
        : command.content

    const refused = this.refuseCorrection(command, content, context)

    if (refused) {
      return refused
    }

    const depreciable = DepreciableAssetValue.of(content)

    if (depreciable instanceof ApplicationError) {
      return depreciable
    }

    if (
      FixedAssetEntity.isCorrection(command) &&
      !depreciable.covers(context.last?.accumulated_yen ?? 0)
    ) {
      return new ConflictError("fixed_asset_cost_below_depreciation")
    }

    const approval = this.approve(command, context)

    if (approval instanceof ApplicationError) {
      return approval
    }

    const disposed = FixedAssetEntity.dispose(command, depreciable, context)

    if (disposed instanceof ApplicationError) {
      return disposed
    }

    const keepsRule = this.status === "in_service" && command.change.type !== "corrected"
    const direct = approval === null && command.change.type !== "withdrawn"

    return new FixedAssetEntity({
      version: command,
      status: this.nextStatus(command),
      pending: FixedAssetEntity.pendingOf(command),
      requestedBy: direct ? context.accountId : this.requestedBy,
      basis:
        command.change.type === "registered" || command.change.type === "corrected"
          ? {
              revision: command.expected_revision + 1,
              application_number: command.change.application_number,
            }
          : this.basis,
      ruleVersion: keepsRule ? this.ruleVersion : depreciable.rule.version,
      residualYen: keepsRule ? this.residualYen : depreciable.rule.residual_yen,
      disposalResult: disposed?.result ?? null,
      smeCap: disposed?.smeCap ?? null,
    })
  }

  private get pendingTerms() {
    switch (this.pending) {
      case null:
        return null
      case "register":
        return this.version.content.terms
      case "correct":
        return this.version.correctedContent?.terms ?? null
      case "dispose":
        return (
          this.version.disposal && {
            name: this.version.name,
            acquisition_cost_yen: this.version.acquisition_cost_yen,
            kind: this.version.disposal.kind,
            on: this.version.disposal.on,
            proceeds_yen: this.version.disposal.proceeds_yen,
          }
        )
    }
  }

  /** 版の変更をこの版の後に足せるか。 */
  private allows(command: FixedAssetChangeValue) {
    const same = command.content.isSameAs(this.version.content)
    const inService = this.status === "in_service"

    switch (command.change.type) {
      case "drafted":
        return !inService
      case "registered":
        return !inService && same
      case "correction_requested":
      case "disposal_requested":
        return inService && this.pending === null && same
      case "corrected":
        return (
          inService &&
          (this.pending === null ||
            (this.pending === "correct" &&
              this.version.correctedContent?.isSameAs(command.content) === true))
        )
      case "disposed":
        return (
          inService &&
          this.pending === "dispose" &&
          same &&
          sameJson(this.version.disposal, command.disposal)
        )
      case "withdrawn":
        return this.pending !== null && same
    }
  }

  /** 訂正が内容を変えていないか、償却を記録した後に変えない項目を変えていれば断る。 */
  private refuseCorrection(
    command: FixedAssetChangeValue,
    content: FixedAssetContentValue,
    context: References,
  ) {
    if (!FixedAssetEntity.isCorrection(command)) {
      return null
    }

    if (this.pending === null && content.isSameAs(this.version.content)) {
      return new ConflictError("fixed_asset_unchanged")
    }

    return context.last !== null && content.hasOtherRecordedTerms(this.version.content)
      ? new ConflictError("fixed_asset_basis_fixed")
      : null
  }

  private static isCorrection(command: FixedAssetChangeValue) {
    return command.change.type === "correction_requested" || command.change.type === "corrected"
  }

  private nextStatus(command: FixedAssetChangeValue) {
    switch (command.change.type) {
      case "drafted":
        return "pending"
      case "disposed":
        return command.disposal?.kind ?? "disposed"
      case "withdrawn":
        return this.pending === "register" ? "withdrawn" : "in_service"
      case "registered":
      case "correction_requested":
      case "corrected":
      case "disposal_requested":
        return "in_service"
    }
  }

  /** 除却の結果の額が、どれも0円以上の整数か。 */
  private static isSettled(result: NonNullable<Props["disposalResult"]>) {
    return [result.accumulated_yen, result.book_value_yen, result.gain_yen, result.loss_yen].every(
      (amount) => Number.isSafeInteger(amount) && amount >= 0,
    )
  }

  private static pendingOf(command: FixedAssetChangeValue) {
    switch (command.change.type) {
      case "drafted":
        return "register"
      case "correction_requested":
        return "correct"
      case "disposal_requested":
        return "dispose"
      case "registered":
      case "corrected":
      case "disposed":
      case "withdrawn":
        return null
    }
  }

  /** 承認の要る版で、直前の申請の版を本文にした承認を確かめ、申請番号を返す。要らなければ null。 */
  private approve(command: FixedAssetChangeValue, context: References) {
    if (
      command.change.type !== "registered" &&
      command.change.type !== "corrected" &&
      command.change.type !== "disposed"
    ) {
      return null
    }

    const number = command.change.application_number

    if (number === null) {
      return this.requiresApproval(command, context.thresholdYen)
        ? new ConflictError("fixed_asset_approval_required")
        : null
    }

    const payload = this.approvalPayload

    return payload && context.approval?.matches(number, payload)
      ? number
      : new ConflictError("fixed_asset_approval_invalid")
  }

  /**
   * 承認が要るか。登録は取得価額が基準以上、訂正は償却の計算が依る項目を変え、前か後の取得価額が基準以上の
   * とき、除却と売却はいつも要る。
   */
  private requiresApproval(command: FixedAssetChangeValue, thresholdYen: number) {
    switch (command.change.type) {
      case "registered":
        return command.acquisition_cost_yen >= thresholdYen
      case "corrected":
        return (
          command.content.hasOtherBasis(this.version.content) &&
          Math.max(this.version.acquisition_cost_yen, command.acquisition_cost_yen) >= thresholdYen
        )
      default:
        return true
    }
  }

  /**
   * 除却と売却の結果。一括償却資産は除却しても3年の損金の算入を続けるので償却を締めず、売却額を益にする。
   * それ以外は除却の月まで償却し、帳簿価額と売却額の差を益か損にする。
   */
  private static dispose(
    command: FixedAssetChangeValue,
    depreciable: DepreciableAssetValue,
    context: References,
  ) {
    if (command.change.type !== "disposed" || !command.disposal) {
      return null
    }

    const month = FixedAssetMonthValue.of(command.disposal.on)

    if (context.last && context.last.to_month > month.value) {
      return new ConflictError("fixed_asset_disposal_before_depreciation")
    }

    const lump = command.method === "lump_sum"
    const year = new FixedAssetYearValue(command.disposal.fiscal_year)
    const catchUp = lump ? null : depreciable.depreciate(context.last, year, month)

    if (catchUp instanceof ApplicationError) {
      return catchUp
    }

    const smeAdding = command.method === "immediate_sme" ? (catchUp?.amount_yen ?? 0) : 0

    const exceeded =
      smeAdding > 0 ? depreciable.rule.checkSmeCap(year, context.smeUsedYen, smeAdding) : null

    if (exceeded) {
      return exceeded
    }

    const accumulated =
      catchUp?.accumulated_yen ??
      context.last?.accumulated_yen ??
      command.opening?.accumulated_yen ??
      0

    const proceeds = command.disposal.proceeds_yen
    const book = command.acquisition_cost_yen - accumulated

    // 取得価額が償却累計額より低い版が残る資産は、取得価額を訂正してから除却する。
    if (book < 0) {
      return new ConflictError("fixed_asset_cost_below_depreciation")
    }

    const gain = lump ? proceeds : Math.max(0, proceeds - book)

    return {
      result: {
        catch_up: catchUp,
        accumulated_yen: accumulated,
        book_value_yen: book,
        gain_yen: gain,
        loss_yen: lump ? 0 : Math.max(0, book - proceeds),
        // 一括償却資産を売却額なしで除却すると仕訳の行が無いので、下書きを作らない。
        journal_entry:
          context.journalEntryId && (!lump || gain > 0)
            ? { id: context.journalEntryId, revision: 1 as const }
            : null,
      },
      smeCap:
        smeAdding > 0
          ? { addingYen: smeAdding, capYen: depreciable.rule.smeCapFor(year) ?? 0 }
          : null,
    }
  }
}
