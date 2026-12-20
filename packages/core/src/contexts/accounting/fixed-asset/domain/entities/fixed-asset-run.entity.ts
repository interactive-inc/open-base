import { z } from "zod"
import {
  FIXED_ASSET_METHODS,
  fixedAssetYenSchema,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import {
  MAX_RUN_LINES,
  fixedAssetRunCommandSchema,
  type FixedAssetRunCommand,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-run-command"
import {
  depreciationLineSchema,
  fixedAssetJournalEntrySchema,
  journalLinesOf,
  type FixedAssetJournalDraft,
  type FixedAssetJournalLine,
} from "@open-base/core/accounting/fixed-asset/domain/schemas/depreciation-line.schema"
import {
  ruleOf,
  type FixedAssetSnapshot,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import {
  computeDepreciation,
  type DepreciationState,
} from "@open-base/core/accounting/fixed-asset/domain/policies/compute-depreciation.policy"
import {
  checkSmeCap,
  smeCapOf,
} from "@open-base/core/accounting/fixed-asset/domain/policies/check-sme-cap.policy"
import { lastDayOf } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"

const runLineSchema = depreciationLineSchema.extend({
  fixed_asset_id: z.uuid(),
  fixed_asset_revision: z.number().int().positive(),
  method: z.enum(FIXED_ASSET_METHODS),
})
export type FixedAssetRunLine = z.infer<typeof runLineSchema>

const derivedSchema = z.strictObject({
  lines: z.array(runLineSchema).min(1).max(MAX_RUN_LINES),
  total_yen: fixedAssetYenSchema,
  /** 仕訳の下書きの日付。償却を記録する最後の月の末日。 */
  entry_date: z.iso.date(),
  journal_entry: fixedAssetJournalEntrySchema.nullable(),
  /** 上限を超えて、この記録に入らなかった資産があるか。 */
  remaining: z.boolean(),
})
const DERIVED_KEYS = Object.keys(derivedSchema.shape)

export const fixedAssetRunSnapshotSchema = fixedAssetRunCommandSchema.safeExtend(
  derivedSchema.shape,
)
export type FixedAssetRunSnapshot = z.infer<typeof fixedAssetRunSnapshotSchema>

export type FixedAssetRunFailure =
  | "fixed_asset_run_empty"
  | "fixed_asset_sme_cap_exceeded"
  | "fixed_asset_rule_unavailable"
  | "fixed_asset_amount_out_of_range"
  | `${string}:${string}`

/** 償却を記録する候補。資産の最新の版と、最後に記録した償却。 */
export type FixedAssetRunCandidate = Readonly<{
  snapshot: FixedAssetSnapshot
  revision: number
  last: DepreciationState | null
}>

export type FixedAssetRunContext = Readonly<{
  /** 仕訳の下書きを作るときの仕訳の識別子。仕訳の勘定科目を設定していなければ null。 */
  journalEntryId: string | null
  /** この事業年度に特例で一度に損金にした取得価額の合計。 */
  smeUsedYen: number
  /** 候補が上限を超えたか。 */
  remaining: boolean
}>

export function fixedAssetRunCommandOf(snapshot: FixedAssetRunSnapshot): FixedAssetRunCommand {
  const entries = Object.entries(snapshot).filter(([key]) => !DERIVED_KEYS.includes(key))
  return fixedAssetRunCommandSchema.parse(Object.fromEntries(entries))
}

/** 償却の仕訳の下書きの行。償却額の合計を借方の減価償却費と貸方の減価償却累計額に置く。 */
export function runJournalLines(snapshot: FixedAssetRunSnapshot): FixedAssetJournalLine[] {
  return journalLinesOf([
    { role: "depreciation", side: "debit", amount_yen: snapshot.total_yen },
    { role: "accumulated", side: "credit", amount_yen: snapshot.total_yen },
  ])
}

/** 償却の記録から起こす仕訳の下書き。下書きを結んでいなければ null。 */
export function runJournalDraft(snapshot: FixedAssetRunSnapshot): FixedAssetJournalDraft | null {
  const entry = snapshot.journal_entry
  if (!entry) return null
  return {
    entry_id: entry.id,
    entry_date: snapshot.entry_date,
    description: `減価償却 ${snapshot.through_month}`,
    lines: runJournalLines(snapshot),
    source: { context: "fixed_asset_depreciation", record_id: snapshot.id, revision: 1 },
    reason: "固定資産の償却の記録から起こした下書き",
  }
}

/**
 * 期間の償却の記録。候補の資産ごとに、前に記録した月の次の月から指定の月までの償却額を計算して一行にする。
 * 記録する月の無い資産と償却を終えた資産は入れず、額が0円の行も月を進めるために入れる。前の事業年度を
 * 記録していない資産や規則を当てられない資産が一つでもあれば、どの資産かを示して記録しない。
 * 特例の資産は事業年度の上限まで。
 */
export class FixedAssetRunEntity {
  private constructor(
    readonly snapshot: Readonly<FixedAssetRunSnapshot>,
    /** 特例の資産を記録したときの、事業年度の上限。保存の時の合計で確かめる。 */
    readonly smeCapYen: number | null,
    /** この記録で特例により一度に損金にする合計。 */
    readonly smeAddingYen: number,
  ) {
    Object.freeze(this)
  }

  static plan(
    input: FixedAssetRunCommand,
    candidates: readonly FixedAssetRunCandidate[],
    context: FixedAssetRunContext,
  ): FixedAssetRunEntity | FixedAssetRunFailure {
    const command = fixedAssetRunCommandSchema.parse(input)
    const lines: FixedAssetRunLine[] = []
    let sme = 0
    let smeRule: ReturnType<typeof ruleOf> | null = null
    for (const candidate of candidates.slice(0, MAX_RUN_LINES)) {
      const { snapshot } = candidate
      const rule = ruleOf(snapshot)
      if (typeof rule === "string") return `${rule}:${snapshot.id}`
      const line = computeDepreciation({
        content: snapshot,
        rule,
        last: candidate.last,
        fiscalYear: command.fiscal_year,
        through: command.through_month,
      })
      if (typeof line === "string") return `${line}:${snapshot.id}`
      if (!line) continue
      if (snapshot.method === "immediate_sme") {
        sme += line.amount_yen
        if (
          smeRule === null ||
          (typeof smeRule !== "string" &&
            (rule.sme_annual_cap_yen ?? 0) < (smeRule.sme_annual_cap_yen ?? 0))
        )
          smeRule = rule
      }
      lines.push({
        fixed_asset_id: snapshot.id,
        fixed_asset_revision: candidate.revision,
        method: snapshot.method,
        ...line,
      })
    }
    if (lines.length === 0) return "fixed_asset_run_empty"
    let smeCap: number | null = null
    if (sme > 0 && smeRule && typeof smeRule !== "string" && smeRule.sme_annual_cap_yen !== null) {
      const cap = checkSmeCap(smeRule, command.fiscal_year, context.smeUsedYen, sme)
      if (cap) return cap
      smeCap = smeCapOf(smeRule.sme_annual_cap_yen, command.fiscal_year)
    }
    const total = lines.reduce((sum, line) => sum + BigInt(line.amount_yen), 0n)
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) return "fixed_asset_amount_out_of_range"
    return new FixedAssetRunEntity(
      fixedAssetRunSnapshotSchema.parse({
        ...command,
        lines,
        total_yen: Number(total),
        entry_date: lastDayOf(command.through_month),
        journal_entry:
          context.journalEntryId && total > 0n ? { id: context.journalEntryId, revision: 1 } : null,
        remaining: context.remaining || candidates.length > MAX_RUN_LINES,
      }),
      smeCap,
      sme,
    )
  }
}
