import type { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import type { FixedAssetRunEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset-run.entity"

type Accounts = Readonly<{
  depreciation: string
  accumulated: string
  asset: string
  proceeds: string
  gain: string
  loss: string
}>

type Draft = Readonly<{
  id: string
  entry_date: string
  description: string
  lines: ReturnType<FixedAssetJournal["line"]>[]
  source: Readonly<{ context: string; record_id: string; revision: number }>
  reason: string
}>

/** 償却と除却の記録から起こす仕訳の下書き。税の行を持たず、証憑も結ばない。 */
export class FixedAssetJournal {
  /** 除却と売却の記録の版から起こす。下書きを結んでいなければ null。 */
  disposal(asset: FixedAssetEntity, accounts: Accounts) {
    const result = asset.disposalResult
    const disposal = asset.version.disposal

    if (!result?.journal_entry || !disposal) {
      return null
    }

    return this.entry({
      id: result.journal_entry.id,
      entry_date: disposal.on,
      description: `${asset.version.name}の${disposal.kind === "sold" ? "売却" : "除却"}`.slice(
        0,
        200,
      ),
      lines: this.disposalLines(asset, result, disposal.proceeds_yen, accounts),
      source: {
        context: "fixed_asset_disposal",
        record_id: asset.id,
        revision: asset.revision,
      },
      reason: "固定資産の除却と売却の記録から起こした下書き",
    })
  }

  /** 期間の償却の記録から起こす。償却額の合計を借方の減価償却費と貸方の減価償却累計額に置く。 */
  depreciation(run: FixedAssetRunEntity, accounts: Accounts) {
    if (!run.journalEntry) {
      return null
    }

    return this.entry({
      id: run.journalEntry.id,
      entry_date: run.entryDate,
      description: `減価償却 ${run.version.through_month}`,
      lines: [
        this.line("debit", accounts.depreciation, run.totalYen),
        this.line("credit", accounts.accumulated, run.totalYen),
      ],
      source: { context: "fixed_asset_depreciation", record_id: run.id, revision: run.revision },
      reason: "固定資産の償却の記録から起こした下書き",
    })
  }

  /** 一括償却資産は除却しても償却を続けるので、売却額と益だけを置く。 */
  private disposalLines(
    asset: FixedAssetEntity,
    result: NonNullable<FixedAssetEntity["disposalResult"]>,
    proceeds: number,
    accounts: Accounts,
  ) {
    if (asset.version.method === "lump_sum") {
      return [
        this.line("debit", accounts.proceeds, proceeds),
        this.line("credit", accounts.gain, result.gain_yen),
      ]
    }

    const catchUp = result.catch_up?.amount_yen ?? 0

    return [
      this.line("debit", accounts.depreciation, catchUp),
      this.line("debit", accounts.accumulated, result.accumulated_yen - catchUp),
      this.line("debit", accounts.proceeds, proceeds),
      this.line("debit", accounts.loss, result.loss_yen),
      this.line("credit", accounts.asset, asset.version.acquisition_cost_yen),
      this.line("credit", accounts.gain, result.gain_yen),
    ]
  }

  private line(side: "debit" | "credit", account: string, amount: number) {
    return {
      side,
      account_code: account,
      sub_account_code: null,
      amount_minor: amount,
      role: "amount" as const,
      tax: null,
      memo: null,
    }
  }

  /** 仕訳の明細は正の額だけを持つので、0円の行を除く。 */
  private entry(draft: Draft) {
    return {
      id: draft.id,
      expected_revision: 0,
      entry_date: draft.entry_date,
      description: draft.description,
      counterparty: null,
      lines: draft.lines.filter((line) => line.amount_minor > 0),
      tax: null,
      source: draft.source,
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: draft.reason,
    }
  }
}
