import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { requestControls } from "@/lib/http/request-controls"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { openOrganizationUnits } from "@open-base/core/company/organization/interface/operations/open-organization-units"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { readJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"
import { readPostedAccountTotals } from "@open-base/core/accounting/journal/interface/queries/read-posted-account-totals"
import type { BudgetPreparation } from "@open-base/core/accounting/budget/application/save-budget"
import type { BudgetVariancePreparation } from "@open-base/core/accounting/budget/application/read-budget-variance"

/**
 * 予算と実績の主体。在籍と予算の権限をSystemとCompanyで確かめる。確定はSystemの申請と判断で、下書きを記録した人
 * 以外の承認を確かめる。明細の科目と実績は仕訳と帳簿の公開操作で読み、科目の版は予算の版の追記と同じバッチで照合する。
 * 組織の単位はCompanyの組織の公開操作で今日の版を読む。科目と実績を読むには仕訳の参照の権限が要る。
 */
export async function prepareBudgetActor(
  c: Context<HonoEnv>,
  permission: "budget:read" | "budget:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("budget:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const requireJournal = () => {
    if (disabled.includes("journal") || !actor.permissionKeys.has("journal:read"))
      throw new HTTPException(403, { message: "journal_reference_forbidden" })
  }
  const procedure = c.env.BUDGET_APPROVAL_PROCEDURE

  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  const authorize = async (number: number, author: string, submittedAt: string) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "budget_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "budget_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }

  /** 明細の科目が取り消していない最新の版かを読み、読んだ版を監査に残す。 */
  const accounts: BudgetPreparation["accounts"] = async (accountIds) => {
    requireJournal()
    const read = await readJournalAccounts(actor.db, accountIds)
    const active = new Set(
      read.accounts.flatMap((account) => (account.status === "active" ? [account.id] : [])),
    )
    await actor.disclose(
      "journal_account",
      read.accounts.map((account) => ({ id: account.id, revision: account.revision })),
    )
    return { unavailable: accountIds.filter((id) => !active.has(id)), guard: read.guard }
  }

  /** 組織の単位の今日の版。期間の終わりの日はその日を含まない。 */
  const organizationUnit: BudgetPreparation["organizationUnit"] = async (organizationUnitId) => {
    const read = await openOrganizationUnits(c).readSnapshot(today)
    if (!read.ok) throw new HTTPException(503, { message: "organization_unavailable" })
    const unit = read.snapshot.units.find(
      (item) =>
        item.organizationUnitId === organizationUnitId &&
        !item.isVoid &&
        item.startsOn <= today &&
        (item.endsOn === null || today < item.endsOn),
    )
    if (!unit) return null
    return {
      id: organizationUnitId,
      period_id: String(unit.periodId),
      period_revision: unit.revision,
      code: unit.code,
      name: unit.officialName,
      organization_revision: read.snapshot.revision,
      as_of: today,
    }
  }

  /** 科目と月の計上した仕訳の合計と締めた月を読み、読んだ科目の版を監査に残す。 */
  const readActuals: BudgetVariancePreparation["readActuals"] = async (input) => {
    requireJournal()
    const facts = await readPostedAccountTotals(actor.db, input)
    if (typeof facts === "string") throw new HTTPException(422, { message: facts })
    await actor.disclose(
      "journal_account",
      facts.accounts.map((account) => ({ id: account.id, revision: account.revision })),
    )
    return facts
  }

  const budget: BudgetPreparation = {
    accountId: actor.accountId,
    authorize,
    accounts,
    organizationUnit,
  }
  const variance: BudgetVariancePreparation = { asOf: actor.now.toISOString(), readActuals }
  return { ...actor, budget, variance }
}
