import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/system/workflow/domain/values/submission-evidence.value"
import { FixedAssetJournal } from "@open-base/core/accounting/fixed-asset/domain/services/fixed-asset-journal.service"
import { FixedAssetEntity } from "@open-base/core/accounting/fixed-asset/domain/entities/fixed-asset.entity"
import { FixedAssetChangeValue } from "@open-base/core/accounting/fixed-asset/domain/values/fixed-asset-change.value"

type Deps = Readonly<{
  fixedAssetRepository: FixedAssetRepository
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
  equipment?: { id: string; revision: number } | undefined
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
    equipment?: { id: string; revision: number } | undefined
    location: { municipality: string; detail: string | null }
    opening: { on: string; accumulated_yen: number; revised_base_yen: number | null } | null
    acquisition_fiscal_year?: { starts_on: string; ends_on: string } | undefined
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
  acquisition_fiscal_year?: { starts_on: string; ends_on: string } | undefined
  non_core_lending?: true | undefined
  key: string
  accountId: string
  procedure: string | undefined
  /** 申請番号から読んだ申請と判断。読めなければその失敗、承認の要らない変更なら null。 */
  submission: SubmissionEvidence | ApplicationError | null
  /** 承認の要る取得価額の基準。 */
  thresholdYen: number
  /** 内容か訂正の内容が指す組織の単位が、今日あるか。指していなければ使わない。 */
  isOrganizationUnitActive: boolean
  equipmentProof?: Parameters<FixedAssetRepository["save"]>[3]
  /** 除却と売却の記録で、除却の日を含む仕訳の月か年度を締めてあるか。ほかの版では使わない。 */
  isDisposalPeriodClosed: boolean
  /** 除却の記録で作る仕訳の下書きの識別子と勘定科目。仕訳の勘定科目を設定していなければ null。 */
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
 * 固定資産の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。承認の申請番号を持つ版は、
 * 直前の申請の版を本文にした本人以外の承認を確かめる。組織の単位は変えた版で今日あることを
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
    const command = new FixedAssetChangeValue({
      name: props.name,
      category: props.category,
      acquired_on: props.acquired_on,
      service_started_on: props.service_started_on,
      acquisition_cost_yen: props.acquisition_cost_yen,
      method: props.method,
      useful_life_years: props.useful_life_years,
      property_tax_class: props.property_tax_class,
      organization_unit_id: props.organization_unit_id,
      equipment: props.equipment,
      location: props.location,
      opening: props.opening,
      id: props.id,
      expected_revision: props.expected_revision,
      correction: props.correction,
      disposal: props.disposal,
      change: props.change,
      reason: props.reason,
      acquisition_fiscal_year: props.acquisition_fiscal_year,
      non_core_lending: props.non_core_lending,
    })

    const loaded = await this.deps.fixedAssetRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("fixed_asset_revision_conflict")
    }

    const target =
      props.change.type === "correction_requested" ? (props.correction ?? command) : command

    if (
      target.equipment &&
      (target.equipment.id !== props.equipmentProof?.id ||
        target.equipment.revision !== props.equipmentProof.revision)
    ) {
      return new ConflictError("fixed_asset_equipment_unavailable")
    }

    const unit = target.organization_unit_id

    if (
      unit !== null &&
      unit !== loaded.latest?.version.organization_unit_id &&
      !props.isOrganizationUnitActive
    ) {
      return new ConflictError("fixed_asset_organization_unavailable")
    }

    const number = "application_number" in props.change ? props.change.application_number : null

    const approval =
      number !== null && loaded.latest && loaded.recordedAt
        ? ApprovedSubmission.verify({
            submission: props.submission,
            author: loaded.latest.requestedBy,
            submittedAt: loaded.recordedAt,
            procedure: props.procedure,
          })
        : null

    if (approval instanceof UnavailableError) {
      return new UnavailableError("fixed_asset_approval_unavailable", undefined, {
        cause: approval,
      })
    }

    if (approval instanceof ApplicationError) {
      return new ConflictError("fixed_asset_approval_invalid", undefined, { cause: approval })
    }

    const last =
      loaded.latest && NEEDS_LAST.has(props.change.type)
        ? await this.deps.fixedAssetRepository.lastDepreciation(props.id)
        : null

    const disposal = props.change.type === "disposed" ? props.disposal : null

    const smeUsed =
      disposal && props.method === "immediate_sme"
        ? await this.deps.fixedAssetRepository.smeUsage(disposal.fiscal_year)
        : 0

    const references = {
      accountId: props.accountId,
      approval,
      thresholdYen: props.thresholdYen,
      last,
      smeUsedYen: smeUsed,
      journalEntryId: disposal ? (props.journal?.entryId ?? null) : null,
    }

    const asset = loaded.latest
      ? loaded.latest.change(command, references)
      : FixedAssetEntity.open(command, references)

    if (asset instanceof ApplicationError) {
      return asset
    }

    if (disposal && props.isDisposalPeriodClosed) {
      return new ConflictError("fixed_asset_period_closed")
    }

    const entry = props.journal
      ? new FixedAssetJournal().disposal(asset, props.journal.accounts)
      : null

    return this.deps.fixedAssetRepository.save(asset, props.key, entry, props.equipmentProof)
  }
}
