import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/http/to-http-exception"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"
import { ReadPostedAccountTotals } from "@open-base/core/accounting/journal/interface/queries/read-posted-account-totals"
import type { BudgetReferences } from "@open-base/core/accounting/budget/application/record-budget"
import type { ReadBudgetActuals } from "@open-base/core/accounting/budget/interface/queries/read-budget-variance"

/**
 * 予算と実績の主体。在籍と予算の権限をSystemとCompanyで確かめる。確定はSystemの申請と判断で、下書きを記録した人
 * 以外の承認を確かめる。明細の科目と実績は仕訳と帳簿の公開操作で読み、科目の版は予算の版の追記と同じバッチで照合する。
 * 組織の単位はCompanyの組織の公開操作で今日の版を読む。科目と実績を読むには仕訳の参照の権限が要る。
 */
export class BudgetIntegration {
  private readonly disabled: ReturnType<typeof resolveDisabledFeatureKeys>
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })

    const today = c.var.businessDateOf(actor.now.toISOString())

    this.today = today
  }
  get accountId() {
    return this.actor.accountId
  }
  get asOf() {
    return this.actor.now.toISOString()
  }
  readonly today: ReturnType<HonoEnv["Variables"]["businessDateOf"]>

  private readonly requireJournal = () => {
    if (this.disabled.includes("journal") || !this.actor.permissionKeys.has("journal:read")) {
      throw new HTTPException(403, { message: "journal_reference_forbidden" })
    }
  }

  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  readonly authorize = async (number: number, author: string, submittedAt: string) => {
    return this.c.var.verifyApproval({
      subject: "budget",
      procedure: this.c.env.BUDGET_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: this.actor.accountId,
      at: this.actor.now,
    })
  }

  /** 明細の科目が取り消していない最新の版かを読み、読んだ版を監査に残す。 */
  readonly accounts: BudgetReferences<D1PreparedStatement>["accounts"] = async (accountIds) => {
    this.requireJournal()
    const read = await new ReadJournalAccounts(this.c).execute({ accountIds })
    const active = new Set(
      read.accounts.flatMap((account) => (account.status === "active" ? [account.id] : [])),
    )
    await this.actor.disclose(
      "journal_account",
      read.accounts.map((account) => ({ id: account.id, revision: account.revision })),
    )
    return { unavailable: accountIds.filter((id) => !active.has(id)), guard: read.guard }
  }

  /** 組織の単位の今日の版。期間の終わりの日はその日を含まない。 */
  readonly organizationUnit: BudgetReferences<D1PreparedStatement>["organizationUnit"] = async (
    organizationUnitId,
  ) => {
    const units = new ReadOrganizationUnits(this.c)
    const active = await units.findActiveOn(organizationUnitId, this.today)
    if (!active) {
      return null
    }
    const unit = active.unit
    return {
      id: organizationUnitId,
      period_id: String(unit.periodId),
      period_revision: unit.revision,
      code: unit.code,
      name: unit.officialName,
      organization_revision: active.revision,
      as_of: this.today,
    }
  }

  /** 科目と月の計上した仕訳の合計と締めた月を読み、読んだ科目の版を監査に残す。 */
  readonly readActuals: ReadBudgetActuals = async (input) => {
    this.requireJournal()
    const facts = await new ReadPostedAccountTotals(this.c).execute(input)
    if (facts instanceof ApplicationError) {
      throw toHttpException(facts)
    }
    await this.actor.disclose(
      "journal_account",
      facts.accounts.map((account) => ({ id: account.id, revision: account.revision })),
    )
    return facts
  }
}
