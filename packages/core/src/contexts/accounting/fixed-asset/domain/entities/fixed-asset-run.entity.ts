import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { depreciationInputRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/depreciation-input-rules"
import { z } from "zod"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"
import { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import {
  type FixedAssetJournalDraft,
  type FixedAssetJournalLine,
  depreciationLineRules,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation-line-rules"
import { type FixedAssetSnapshot } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import { FixedAssetRuleResolver } from "@open-base/core/accounting/fixed-asset/lib/depreciation/resolve-fixed-asset-rule"
import {
  type DepreciationState,
  DepreciationCalculator,
} from "@open-base/core/accounting/fixed-asset/lib/depreciation/compute-depreciation"
import { SmallAssetCap } from "@open-base/core/accounting/fixed-asset/lib/depreciation/check-sme-cap"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

const runLineSchema = depreciationLineRules.schema.extend({
  fixed_asset_id: z.uuid(),
  fixed_asset_revision: z.number().int().positive(),
  method: z.enum(depreciationInputRules.FIXED_ASSET_METHODS),
})
type FixedAssetRunLine = z.infer<typeof runLineSchema>

const derivedSchema = z.strictObject({
  lines: z.array(runLineSchema).min(1).max(FixedAssetRunChangeValue.MAX_RUN_LINES),
  total_yen: FixedAssetChangeValue.yenSchema,
  /** 仕訳の下書きの日付。償却を記録する最後の月の末日。 */
  entry_date: z.iso.date(),
  journal_entry: depreciationLineRules.fixedAssetJournalEntrySchema.nullable(),
  /** 上限を超えて、この記録に入らなかった資産があるか。 */
  remaining: z.boolean(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const fixedAssetRunSnapshotSchema = FixedAssetRunChangeValue.schema.safeExtend(
  derivedSchema.shape,
)
export type FixedAssetRunSnapshot = z.infer<typeof fixedAssetRunSnapshotSchema>

/** 償却を記録する候補。資産の最新の版と、最後に記録した償却。 */
export type FixedAssetRunCandidate = Readonly<{
  snapshot: FixedAssetSnapshot
  revision: number
  last: DepreciationState | null
}>

type FixedAssetRunContext = Readonly<{
  /** 仕訳の下書きを作るときの仕訳の識別子。仕訳の勘定科目を設定していなければ null。 */
  journalEntryId: string | null
  /** この事業年度に特例で一度に損金にした取得価額の合計。 */
  smeUsedYen: number
  /** 候補が上限を超えたか。 */
  remaining: boolean
}>

type Props = Readonly<{
  id: string
  expectedRevision: 0
  fiscalYear: { starts_on: string; ends_on: string }
  throughMonth: string
  reason: string
  lines: FixedAssetRunLine[]
  totalYen: number
  entryDate: string
  journalEntry: { id: string; revision: 1 } | null
  remaining: boolean
  smeCapYen: number | null
  smeAddingYen: number
}>

/**
 * 期間の償却の記録。候補の資産ごとに、前に記録した月の次の月から指定の月までの償却額を計算して一行にする。
 * 記録する月の無い資産と償却を終えた資産は入れず、額が0円の行も月を進めるために入れる。前の事業年度を
 * 記録していない資産や規則を当てられない資産が一つでもあれば、どの資産かを示して記録しない。
 * 特例の資産は事業年度の上限まで。
 */
export class FixedAssetRunEntity {
  readonly id
  readonly expectedRevision
  readonly fiscalYear
  readonly throughMonth
  readonly reason
  readonly lines
  readonly totalYen
  readonly entryDate
  readonly journalEntry
  readonly remaining
  readonly smeCapYen
  readonly smeAddingYen

  private constructor(props: Props) {
    this.id = props.id
    this.expectedRevision = props.expectedRevision
    this.fiscalYear = props.fiscalYear
    this.throughMonth = props.throughMonth
    this.reason = props.reason
    this.lines = props.lines
    this.totalYen = props.totalYen
    this.entryDate = props.entryDate
    this.journalEntry = props.journalEntry
    this.remaining = props.remaining
    this.smeCapYen = props.smeCapYen
    this.smeAddingYen = props.smeAddingYen
    Object.freeze(this)
  }

  /** 現在の状態から履歴に残す業務項目だけを取り出す。 */
  toSnapshot() {
    return {
      id: this.id,
      expected_revision: this.expectedRevision,
      fiscal_year: this.fiscalYear,
      through_month: this.throughMonth,
      reason: this.reason,
      lines: this.lines,
      total_yen: this.totalYen,
      entry_date: this.entryDate,
      journal_entry: this.journalEntry,
      remaining: this.remaining,
    }
  }

  static commandOf(snapshot: FixedAssetRunSnapshot): Readonly<FixedAssetRunChangeValue> {
    const entries = Object.entries(snapshot).filter((entry) => !DERIVED_KEYS.includes(entry[0]))

    return FixedAssetRunChangeValue.schema.parse(Object.fromEntries(entries))
  }

  /** 償却の仕訳の下書きの行。償却額の合計を借方の減価償却費と貸方の減価償却累計額に置く。 */
  private static journalLinesOf(snapshot: FixedAssetRunSnapshot): FixedAssetJournalLine[] {
    return depreciationLineRules.journalLinesOf([
      { role: "depreciation", side: "debit", amount_yen: snapshot.total_yen },
      { role: "accumulated", side: "credit", amount_yen: snapshot.total_yen },
    ])
  }

  /** 償却の記録から起こす仕訳の下書き。下書きを結んでいなければ null。 */
  static journalDraftOf(snapshot: FixedAssetRunSnapshot): FixedAssetJournalDraft | null {
    const entry = snapshot.journal_entry

    if (!entry) {
      return null
    }

    return {
      entry_id: entry.id,
      entry_date: snapshot.entry_date,
      description: `減価償却 ${snapshot.through_month}`,
      lines: FixedAssetRunEntity.journalLinesOf(snapshot),
      source: { context: "fixed_asset_depreciation", record_id: snapshot.id, revision: 1 },
      reason: "固定資産の償却の記録から起こした下書き",
    }
  }

  /** 記録できない資産を識別子に添えて示す。 */
  private static failureFor(assetId: string, cause: ApplicationError) {
    return new ConflictError(`${cause.code}:${assetId}`, undefined, { cause })
  }

  static plan(
    input: FixedAssetRunChangeValue,
    candidates: readonly FixedAssetRunCandidate[],
    context: FixedAssetRunContext,
  ): FixedAssetRunEntity | ConflictError {
    const command = new FixedAssetRunChangeValue(input)
    const lines: FixedAssetRunLine[] = []
    let sme = 0
    let smeRule: ReturnType<typeof FixedAssetRuleResolver.resolveFixedAssetRule> | null = null

    for (const candidate of candidates.slice(0, FixedAssetRunChangeValue.MAX_RUN_LINES)) {
      const snapshot = candidate.snapshot
      const rule = FixedAssetRuleResolver.resolveFixedAssetRule(snapshot)

      if (rule instanceof ApplicationError) {
        return FixedAssetRunEntity.failureFor(snapshot.id, rule)
      }

      const line = DepreciationCalculator.computeDepreciation({
        content: snapshot,
        rule,
        last: candidate.last,
        fiscalYear: command.fiscal_year,
        through: command.through_month,
      })

      if (line instanceof ApplicationError) {
        return FixedAssetRunEntity.failureFor(snapshot.id, line)
      }

      if (!line) {
        continue
      }

      if (snapshot.method === "immediate_sme") {
        sme += line.amount_yen

        if (
          smeRule === null ||
          (!(smeRule instanceof ApplicationError) &&
            (rule.sme_annual_cap_yen ?? 0) < (smeRule.sme_annual_cap_yen ?? 0))
        ) {
          smeRule = rule
        }
      }

      lines.push({
        fixed_asset_id: snapshot.id,
        fixed_asset_revision: candidate.revision,
        method: snapshot.method,
        ...line,
      })
    }

    if (lines.length === 0) {
      return new ConflictError("fixed_asset_run_empty")
    }

    let smeCap: number | null = null

    if (
      sme > 0 &&
      smeRule &&
      !(smeRule instanceof ApplicationError) &&
      smeRule.sme_annual_cap_yen !== null
    ) {
      const cap = SmallAssetCap.checkSmeCap(smeRule, command.fiscal_year, context.smeUsedYen, sme)

      if (cap) {
        return cap
      }

      smeCap = SmallAssetCap.smeCapOf(smeRule.sme_annual_cap_yen, command.fiscal_year)
    }

    const total = lines.reduce((sum, line) => sum + BigInt(line.amount_yen), 0n)

    if (total > BigInt(Number.MAX_SAFE_INTEGER)) {
      return new ConflictError("fixed_asset_amount_out_of_range")
    }

    const fields: Readonly<FixedAssetRunSnapshot> = fixedAssetRunSnapshotSchema.parse({
      id: command.id,
      expected_revision: command.expected_revision,
      fiscal_year: command.fiscal_year,
      through_month: command.through_month,
      reason: command.reason,
      lines,
      total_yen: Number(total),
      entry_date: fixedAssetMonthRules.lastDayOf(command.through_month),
      journal_entry:
        context.journalEntryId && total > 0n ? { id: context.journalEntryId, revision: 1 } : null,
      remaining: context.remaining || candidates.length > FixedAssetRunChangeValue.MAX_RUN_LINES,
    })

    return new FixedAssetRunEntity({
      id: fields.id,
      expectedRevision: fields.expected_revision,
      fiscalYear: fields.fiscal_year,
      throughMonth: fields.through_month,
      reason: fields.reason,
      lines: fields.lines,
      totalYen: fields.total_yen,
      entryDate: fields.entry_date,
      journalEntry: fields.journal_entry,
      remaining: fields.remaining,
      smeCapYen: smeCap,
      smeAddingYen: sme,
    })
  }
}
