import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import type { FixedAssetRunRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset-run.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { FixedAssetRunChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-run-change.value"
import { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import { FixedAssetRunEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"

type Deps = Readonly<{
  fixedAssetRunRepository: FixedAssetRunRepository
  fixedAssetRepository: FixedAssetRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  fiscal_year: { starts_on: string; ends_on: string }
  through_month: string
  reason: string
  key: string
  /** 記録する最後の月の末日を含む仕訳の月か年度を締めてあるか。 */
  isPeriodClosed: boolean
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
    const command = new FixedAssetRunChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      fiscal_year: props.fiscal_year,
      through_month: props.through_month,
      reason: props.reason,
    })

    const loaded = await this.deps.fixedAssetRunRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? loaded.replay.summary
        : new ConflictError("idempotency_key_reused")
    }

    if (loaded.latest) {
      return new ConflictError("fixed_asset_run_revision_conflict")
    }

    if (props.isPeriodClosed) {
      return new ConflictError("fixed_asset_period_closed")
    }

    const candidates = await this.deps.fixedAssetRepository.candidates(
      props.through_month,
      FixedAssetRunEntity.MAX_LINES + 1,
    )

    const sme = candidates.some((candidate) => candidate.asset.version.method === "immediate_sme")

    const run = FixedAssetRunEntity.plan(command, candidates, {
      journalEntryId: props.journal?.entryId ?? null,
      smeUsedYen: sme ? await this.deps.fixedAssetRepository.smeUsage(props.fiscal_year) : 0,
      remaining: false,
    })

    if (run instanceof ApplicationError) {
      return run
    }

    const entry = props.journal
      ? new FixedAssetJournal().depreciation(run, props.journal.accounts)
      : null

    const saved = await this.deps.fixedAssetRunRepository.save(run, props.key, entry)

    return saved instanceof ApplicationError ? saved : run.summary
  }
}
