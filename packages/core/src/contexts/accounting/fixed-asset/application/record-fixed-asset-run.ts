import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import { summaryOf } from "@open-base/core/accounting/fixed-asset/lib/runs/utils"
import { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import { FixedAssetRunEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"
import { fixedAssetMonthRules } from "@open-base/core/accounting/fixed-asset/lib/depreciation/fixed-asset-month-rules"

type Deps = Readonly<{
  fixedAssetRunRepository: FixedAssetRunRepository
  fixedAssetRepository: FixedAssetRepository
  readJournalDateClosure: ReadJournalDateClosure
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  fiscal_year: { starts_on: string; ends_on: string }
  through_month: string
  reason: string
  key: string
  /** 作る仕訳の下書きの識別子と勘定科目。仕訳の勘定科目を設定していなければ null。 */
  journal: {
    entryId: string
    accounts: {
      depreciation: string
      accumulated: string
      asset: string
      proceeds: string
      gain: string
      loss: string
    }
  } | null
}>

/**
 * 期間の償却を記録する。同じ冪等キーの再送は保存済みの記録を返し、内容が違えば拒否する。仕訳の下書きの日付（記録する
 * 最後の月の末日）を含む仕訳の期間を締めていれば記録しない。各資産は前に記録した月の次の月から記録するので、同じ月を
 * 二度記録せず、上限を超えた資産は同じ月の次の記録で拾う。償却額の合計が正なら、仕訳の下書きを同じバッチで作る。
 */
export class RecordFixedAssetRun {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = omitKeys(props, ["key", "journal"])
    const loaded = await this.deps.fixedAssetRunRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      return sameJson(FixedAssetRunEntity.commandOf(replay.snapshot), command)
        ? summaryOf(replay.snapshot, replay.revision)
        : new ConflictError("idempotency_key_reused")
    }

    if (latest) {
      return new ConflictError("fixed_asset_run_revision_conflict")
    }

    const closure = await this.deps.readJournalDateClosure.execute({
      date: fixedAssetMonthRules.lastDayOf(props.through_month),
    })

    if (closure.closed_periods.length) {
      return new ConflictError("fixed_asset_period_closed")
    }

    const candidates = await this.deps.fixedAssetRepository.candidates(
      props.through_month,
      FixedAssetRunChangeValue.MAX_RUN_LINES + 1,
    )

    const sme = candidates.some((candidate) => candidate.snapshot.method === "immediate_sme")

    const run = FixedAssetRunEntity.plan(command, candidates, {
      journalEntryId: props.journal?.entryId ?? null,
      smeUsedYen: sme ? await this.deps.fixedAssetRepository.smeUsage(props.fiscal_year) : 0,
      remaining: false,
    })

    if (run instanceof ApplicationError) {
      return run
    }

    const draft = FixedAssetRunEntity.journalDraftOf(run.toSnapshot())

    const entry =
      draft && props.journal ? new FixedAssetJournal().entry(draft, props.journal.accounts) : null

    const saved = await this.deps.fixedAssetRunRepository.save(run, props.key, entry)

    return saved instanceof ApplicationError ? saved : summaryOf(run.toSnapshot(), saved.revision)
  }
}
