import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareFixedAssetJournal } from "@/api/http/prepare-fixed-asset-journal"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { requestControls } from "@/lib/http/request-controls"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { openOrganizationUnits } from "@open-base/core/company/organization/interface/operations/open-organization-units"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { readJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import type { FixedAssetPreparation } from "@open-base/core/accounting/fixed-asset/application/save-fixed-asset"
import type { FixedAssetRunPreparation } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset-run"

type FixedAssetPermission =
  | "fixed_asset:read"
  | "fixed_asset:write"
  | "fixed_asset:depreciate"
  | "fixed_asset:dispose"

/** `FIXED_ASSET_APPROVAL_THRESHOLD_YEN` の基準。未設定なら0円で、すべての登録に承認を求める。形が違えば例外。 */
export function parseFixedAssetApprovalThreshold(value: string | undefined) {
  if (value === undefined || value.trim() === "") return 0
  const trimmed = value.trim()
  const parsed = Number(trimmed)
  if (!/^\d{1,15}$/.test(trimmed) || !Number.isSafeInteger(parsed))
    throw new HTTPException(503, { message: "fixed_asset_approval_threshold_unavailable" })
  return parsed
}

/**
 * 固定資産の主体。在籍と固定資産の権限をSystemとCompanyで確かめる。承認の要る登録、訂正、除却と売却はSystemの申請と
 * 判断で、申請の版を記録した人以外の承認を確かめる。組織の単位はCompanyの組織の公開操作で今日の版を読む。期間の償却と
 * 除却は仕訳と帳簿の公開操作で締めた期間を読み、仕訳の下書きを同じバッチに並べるので、仕訳の参照の権限が要る。
 */
export async function prepareFixedAssetActor(
  c: Context<HonoEnv>,
  permission: FixedAssetPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("fixed_asset:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const requireJournal = () => {
    if (disabled.includes("journal") || !actor.permissionKeys.has("journal:read"))
      throw new HTTPException(403, { message: "journal_reference_forbidden" })
  }
  const procedure = c.env.FIXED_ASSET_APPROVAL_PROCEDURE

  /** 申請番号の承認を、申請の版を記録した人と、その版を記録した時刻で確かめる。 */
  const authorize: FixedAssetPreparation["authorize"] = async (number, author, submittedAt) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "fixed_asset_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "fixed_asset_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }

  /** 組織の単位が今日あるか。期間の終わりの日はその日を含まない。 */
  const organizationUnit: FixedAssetPreparation["organizationUnit"] = async (id) => {
    const today = resolveCompanyBusinessDate({
      timeZone: c.env.COMPANY_TIME_ZONE,
      now: actor.now.toISOString(),
    })
    if (today instanceof Error)
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    const read = await openOrganizationUnits(c).readSnapshot(today)
    if (!read.ok) throw new HTTPException(503, { message: "organization_unavailable" })
    return read.snapshot.units.some(
      (item) =>
        item.organizationUnitId === id &&
        !item.isVoid &&
        item.startsOn <= today &&
        (item.endsOn === null || today < item.endsOn),
    )
  }

  /** 日付を含む仕訳の期間を締めていなければ、保存の時まで締めないことを確かめる文。 */
  const openPeriod: FixedAssetPreparation["openPeriod"] = async (date) => {
    requireJournal()
    const closure = await readJournalDateClosure(actor.db, date)
    return closure.closed_periods.length > 0 ? "closed" : closure.guard
  }

  /** 仕訳の下書きは、期間の償却と除却の記録だけが作る。 */
  const journal = () => {
    requireJournal()
    return prepareFixedAssetJournal(actor, disabled, c.env.FIXED_ASSET_JOURNAL_ACCOUNTS)
  }

  const fixedAsset = (withJournal: boolean): FixedAssetPreparation => ({
    accountId: actor.accountId,
    thresholdYen: parseFixedAssetApprovalThreshold(c.env.FIXED_ASSET_APPROVAL_THRESHOLD_YEN),
    authorize,
    organizationUnit,
    openPeriod,
    journal: withJournal ? journal() : null,
  })
  const run = (): FixedAssetRunPreparation => ({ openPeriod, journal: journal() })
  return { ...actor, fixedAsset, run }
}
