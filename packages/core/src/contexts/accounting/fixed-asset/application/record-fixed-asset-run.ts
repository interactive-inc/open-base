import {
  MAX_RUN_LINES,
  fixedAssetRunCommandSchema,
  type FixedAssetRunCommand,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-run-command"
import {
  FixedAssetRunEntity,
  fixedAssetRunCommandOf,
  runJournalDraft,
  type FixedAssetRunSnapshot,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import { lastDayOf } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-month.value"
import type { FixedAssetJournalDraft } from "@open-base/core/accounting/fixed-asset/domain/schemas/depreciation-line.schema"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"

type Context = Readonly<{
  runs: Pick<FixedAssetRunRepository, "load" | "save">
  assets: Pick<FixedAssetRepository, "candidates" | "smeUsage" | "smeGuard">
}>

/** 記録の要約。再送でも同じ形を返す。 */
const summaryOf = (snapshot: FixedAssetRunSnapshot, revision: number) => ({
  id: snapshot.id,
  revision,
  lines: snapshot.lines.length,
  total_yen: snapshot.total_yen,
  journal_entry: snapshot.journal_entry,
  remaining: snapshot.remaining,
})

/** 合成側が仕訳と帳簿の公開操作から用意する。形は登録と除却の準備と同じ。 */
export type FixedAssetRunPreparation = Readonly<{
  /** 日付を含む仕訳の期間を締めていなければ、保存の時まで締めないことを確かめる文。締めてあれば `closed`。 */
  openPeriod: (date: string) => Promise<D1PreparedStatement | "closed">
  /** 仕訳の下書きを作る準備。仕訳の勘定科目を設定していなければ null。 */
  journal: Readonly<{
    entryId: string
    open: (
      draft: FixedAssetJournalDraft,
      key: string,
    ) => Promise<readonly D1PreparedStatement[] | string>
  }> | null
}>

/**
 * 期間の償却を記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が違えば拒否する。仕訳の下書きの日付（記録する
 * 最後の月の末日）を含む仕訳の期間を締めていれば記録しない。各資産は前に記録した月の次の月から記録するので、同じ月を
 * 二度記録せず、上限を超えた資産は同じ月の次の記録で拾う。償却額の合計が正なら、仕訳の下書きを同じバッチで作る。
 */
export async function recordFixedAssetRun(
  c: Context,
  input: FixedAssetRunCommand,
  key: string,
  preparation: FixedAssetRunPreparation,
) {
  const command = fixedAssetRunCommandSchema.parse(input)
  const { replay, latest } = await c.runs.load(command.id, key)
  if (replay)
    return JSON.stringify(fixedAssetRunCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? summaryOf(replay.snapshot, replay.revision)
      : "idempotency_key_reused"
  if (latest) return "fixed_asset_run_revision_conflict"
  const period = await preparation.openPeriod(lastDayOf(command.through_month))
  if (period === "closed") return "fixed_asset_period_closed"
  const candidates = await c.assets.candidates(command.through_month, MAX_RUN_LINES + 1)
  const sme = candidates.some((candidate) => candidate.snapshot.method === "immediate_sme")
  const run = FixedAssetRunEntity.plan(command, candidates, {
    journalEntryId: preparation.journal?.entryId ?? null,
    smeUsedYen: sme ? await c.assets.smeUsage(command.fiscal_year) : 0,
    remaining: false,
  })
  if (typeof run === "string") return run
  const references = [period]
  if (run.smeCapYen !== null && run.smeAddingYen > 0)
    references.push(c.assets.smeGuard(command.fiscal_year, run.smeAddingYen, run.smeCapYen))
  const draft = runJournalDraft(run.snapshot)
  if (draft && preparation.journal) {
    const statements = await preparation.journal.open(draft, key)
    if (typeof statements === "string") return statements
    references.push(...statements)
  }
  const saved = await c.runs.save(run, key, references)
  return typeof saved === "string" ? saved : summaryOf(run.snapshot, saved.revision)
}
