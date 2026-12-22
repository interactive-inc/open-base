import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import type { FixedAssetJournalDraft } from "@open-base/core/accounting/fixed-asset/lib/depreciation-line-rules"
import { SmallAssetCap } from "@open-base/core/accounting/fixed-asset/lib/depreciation/check-sme-cap"

type Deps = Readonly<{
  fixedAssetRepository: FixedAssetRepository
}> &
  FixedAssetReferences<WriteEffect>

/** 仕訳と帳簿へ下書きを渡す準備。仕訳の勘定科目を設定していなければ null。 */
export type FixedAssetJournalWriter<Effect extends object> = Readonly<{
  /** この要求で作る下書きの仕訳の識別子。 */
  entryId: string
  /** 下書きを検証し、保存と同じバッチに並べる文を返す。 */
  open: (
    draft: FixedAssetJournalDraft,
    key: string,
  ) => Promise<readonly Effect[] | ApplicationError>
}>

/** 合成側がSystemの承認、Companyの組織、仕訳と帳簿の公開操作から用意する。 */
export type FixedAssetReferences<Effect extends object> = Readonly<{
  accountId: string
  /** 承認の要る取得価額の基準。 */
  thresholdYen: number
  /** 申請番号の承認を、申請した人と申請の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: Effect }>
  /** 組織の単位が今日あるか。 */
  organizationUnit: (organizationUnitId: string) => Promise<boolean>
  /** 日付を含む仕訳の期間を締めていなければ、保存の時まで締めないことを確かめる文。締めてあれば `closed`。 */
  openPeriod: (date: string) => Promise<Effect | "closed">
  journal: FixedAssetJournalWriter<Effect> | null
}>

const NEEDS_LAST = new Set(["correction_requested", "corrected", "disposed"])

type Props = Readonly<{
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
  id: string
  expected_revision: number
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
  non_core_lending?: true | undefined
  key: string
}>

/**
 * 固定資産の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。承認の申請番号を持つ版は、
 * 直前の申請の版を本文にした本人以外の承認を合成側で確かめ、同じバッチで照合する。組織の単位は変えた版で今日あることを
 * 確かめる。除却と売却の記録は、除却の日の仕訳の期間を締めていないことを確かめ、除却の月までの償却と仕訳の下書きを
 * 同じバッチで記録する。
 */
export class RecordFixedAsset {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.fixedAssetRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    const recordedAt = loaded.recordedAt

    if (replay) {
      return sameJson(FixedAssetEntity.commandOf(replay.snapshot), omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((latest ? latest.expected_revision + 1 : 0) !== props.expected_revision) {
      return new ConflictError("fixed_asset_revision_conflict")
    }

    const change = props.change

    const target =
      change.type === "correction_requested"
        ? (props.correction ?? omitKeys(props, ["key"]))
        : omitKeys(props, ["key"])

    const unit = target.organization_unit_id

    if (unit !== null && unit !== latest?.organization_unit_id) {
      if (!(await this.deps.organizationUnit(unit))) {
        return new ConflictError("fixed_asset_organization_unavailable")
      }
    }

    const number = "application_number" in change ? change.application_number : null

    const authorization =
      number !== null && latest && recordedAt
        ? await this.deps.authorize(number, latest.requested_by, recordedAt)
        : null

    const last =
      latest && NEEDS_LAST.has(change.type)
        ? await this.deps.fixedAssetRepository.lastDepreciation(props.id)
        : null

    const disposal = change.type === "disposed" ? props.disposal : null

    const smeUsed =
      disposal && props.method === "immediate_sme"
        ? await this.deps.fixedAssetRepository.smeUsage(disposal.fiscal_year)
        : 0

    const asset = FixedAssetEntity.change(latest, omitKeys(props, ["key"]), {
      accountId: this.deps.accountId,
      approval: authorization?.approval ?? null,
      thresholdYen: this.deps.thresholdYen,
      last,
      smeUsedYen: smeUsed,
      journalEntryId: disposal ? (this.deps.journal?.entryId ?? null) : null,
    })

    if (asset instanceof ApplicationError) {
      return asset
    }

    const references = authorization ? [authorization.guard] : []

    if (disposal) {
      const period = await this.deps.openPeriod(disposal.on)

      if (period === "closed") {
        return new ConflictError("fixed_asset_period_closed")
      }

      references.push(period)

      const catchUp = asset.disposalResult?.catch_up
      const cap = asset.rule.sme_annual_cap_yen

      if (props.method === "immediate_sme" && catchUp && catchUp.amount_yen > 0 && cap !== null) {
        references.push(
          this.deps.fixedAssetRepository.smeGuard(
            disposal.fiscal_year,
            catchUp.amount_yen,
            SmallAssetCap.smeCapOf(cap, disposal.fiscal_year),
          ),
        )
      }

      const draft = FixedAssetEntity.disposalJournalDraftOf(asset.toSnapshot())

      if (draft && this.deps.journal) {
        const statements = await this.deps.journal.open(draft, props.key)

        if (statements instanceof ApplicationError) {
          return statements
        }

        references.push(...statements)
      }
    }

    return this.deps.fixedAssetRepository.save(asset, props.key, references)
  }
}
