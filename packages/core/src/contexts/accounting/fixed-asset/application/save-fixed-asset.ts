import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  fixedAssetCommandSchema,
  type FixedAssetCommand,
} from "@open-base/core/accounting/fixed-asset/domain/fixed-asset-command"
import {
  FixedAssetEntity,
  disposalJournalDraft,
  fixedAssetCommandOf,
} from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import type { FixedAssetJournalDraft } from "@open-base/core/accounting/fixed-asset/domain/schemas/depreciation-line.schema"
import { smeCapOf } from "@open-base/core/accounting/fixed-asset/domain/policies/check-sme-cap.policy"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

type Context = Readonly<{
  assets: Pick<FixedAssetRepository, "load" | "lastDepreciation" | "smeUsage" | "smeGuard" | "save">
}>

/** 仕訳と帳簿へ下書きを渡す準備。仕訳の勘定科目を設定していなければ null。 */
export type FixedAssetJournalPreparation = Readonly<{
  /** この要求で作る下書きの仕訳の識別子。 */
  entryId: string
  /** 下書きを検証し、保存と同じバッチに並べる文を返す。 */
  open: (
    draft: FixedAssetJournalDraft,
    key: string,
  ) => Promise<readonly D1PreparedStatement[] | string>
}>

/** 合成側がSystemの承認、Companyの組織、仕訳と帳簿の公開操作から用意する。 */
export type FixedAssetPreparation = Readonly<{
  accountId: string
  /** 承認の要る取得価額の基準。 */
  thresholdYen: number
  /** 申請番号の承認を、申請した人と申請の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 組織の単位が今日あるか。 */
  organizationUnit: (organizationUnitId: string) => Promise<boolean>
  /** 日付を含む仕訳の期間を締めていなければ、保存の時まで締めないことを確かめる文。締めてあれば `closed`。 */
  openPeriod: (date: string) => Promise<D1PreparedStatement | "closed">
  journal: FixedAssetJournalPreparation | null
}>

const NEEDS_LAST = new Set(["correction_requested", "corrected", "disposed"])

/**
 * 固定資産の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。承認の申請番号を持つ版は、
 * 直前の申請の版を本文にした本人以外の承認を合成側で確かめ、同じバッチで照合する。組織の単位は変えた版で今日あることを
 * 確かめる。除却と売却の記録は、除却の日の仕訳の期間を締めていないことを確かめ、除却の月までの償却と仕訳の下書きを
 * 同じバッチで記録する。
 */
export async function saveFixedAsset(
  c: Context,
  input: FixedAssetCommand,
  key: string,
  preparation: FixedAssetPreparation,
) {
  const command = fixedAssetCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await c.assets.load(command.id, key)
  if (replay)
    return JSON.stringify(fixedAssetCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "fixed_asset_revision_conflict"
  const { change } = command
  const target = change.type === "correction_requested" ? (command.correction ?? command) : command
  const unit = target.organization_unit_id
  if (unit !== null && unit !== latest?.organization_unit_id) {
    if (!(await preparation.organizationUnit(unit))) return "fixed_asset_organization_unavailable"
  }
  const number = "application_number" in change ? change.application_number : null
  const authorization =
    number !== null && latest && recordedAt
      ? await preparation.authorize(number, latest.requested_by, recordedAt)
      : null
  const last =
    latest && NEEDS_LAST.has(change.type) ? await c.assets.lastDepreciation(command.id) : null
  const disposal = change.type === "disposed" ? command.disposal : null
  const smeUsed =
    disposal && command.method === "immediate_sme"
      ? await c.assets.smeUsage(disposal.fiscal_year)
      : 0
  const asset = FixedAssetEntity.change(latest, command, {
    accountId: preparation.accountId,
    approval: authorization?.approval ?? null,
    thresholdYen: preparation.thresholdYen,
    last,
    smeUsedYen: smeUsed,
    journalEntryId: disposal ? (preparation.journal?.entryId ?? null) : null,
  })
  if (typeof asset === "string") return asset
  const references = authorization ? [authorization.guard] : []
  if (disposal) {
    const period = await preparation.openPeriod(disposal.on)
    if (period === "closed") return "fixed_asset_period_closed"
    references.push(period)
    const catchUp = asset.snapshot.disposal_result?.catch_up
    const cap = asset.rule.sme_annual_cap_yen
    if (command.method === "immediate_sme" && catchUp && catchUp.amount_yen > 0 && cap !== null)
      references.push(
        c.assets.smeGuard(
          disposal.fiscal_year,
          catchUp.amount_yen,
          smeCapOf(cap, disposal.fiscal_year),
        ),
      )
    const draft = disposalJournalDraft(asset.snapshot)
    if (draft && preparation.journal) {
      const statements = await preparation.journal.open(draft, key)
      if (typeof statements === "string") return statements
      references.push(...statements)
    }
  }
  return c.assets.save(asset, key, references)
}
