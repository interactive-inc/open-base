import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { ReadJournalAccounts } from "@open-base/core/accounting/journal/interface/queries/read-journal-accounts"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { budgetInputSchema } from "@/api/http/accounting/budget-input"
import { budgetMonthRules } from "@open-base/core/accounting/budget/lib/budget-month-rules"
import { RecordBudget } from "@open-base/core/accounting/budget/application/record-budget"
import { BudgetRepository } from "@open-base/core/accounting/budget/infrastructure/repositories/budget.repository"

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["draft", "confirmed", "cancelled"]).optional(),
  scope: z.enum(["company", "organization"]).optional(),
  organization_id: z.uuid().lowercase().optional(),
  month: z.string().regex(budgetMonthRules.BUDGET_MONTH_PATTERN).optional(),
})

// @authorization permission - 在籍と予算の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("budget:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const budgetRepository = new BudgetRepository(context)
    const data = await budgetRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍、予算の変更権限、仕訳の参照権限を検査し、確定は下書きを記録した人以外のSystemの承認を求め、明細の科目と組織の単位を保存の前に確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", budgetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("budget:write", "budget:read")
    const requiresAccounts = command.change.type !== "cancelled" && command.lines.length > 0
    if (requiresAccounts) {
      requireReadableFeature(c, actor, {
        key: "journal",
        message: "journal_reference_forbidden",
      })
    }
    const today = c.var.businessDateOf(actor.now.toISOString())
    const found =
      command.scope.kind === "organization"
        ? await new ReadOrganizationUnits(c).findActiveOn(command.scope.organization_id, today)
        : null
    const context = withRevisionAccess(c, actor)
    const accountIds = requiresAccounts ? command.lines.map((line) => line.account_id) : []
    const accounts = requiresAccounts
      ? await new ReadJournalAccounts(context).execute({ accountIds })
      : []
    const budgetRepository = new BudgetRepository(context)
    const recordBudget = new RecordBudget(context, {
      budgetRepository,
    })
    const result = await recordBudget.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.BUDGET_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.BUDGET_APPROVAL_PROCEDURE,
      }),
      areAccountsActive: accountIds.every((id) =>
        accounts.some((account) => account.id === id && account.status === "active"),
      ),
      organizationUnit:
        command.scope.kind === "organization" && found
          ? {
              id: command.scope.organization_id,
              period_id: String(found.unit.periodId),
              period_revision: found.unit.revision,
              code: found.unit.code,
              name: found.unit.officialName,
              organization_revision: found.revision,
              as_of: today,
            }
          : null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
