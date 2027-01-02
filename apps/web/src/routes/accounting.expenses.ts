import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readCostAllocations } from "@/api/http/accounting/read-cost-allocations"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { parseExpenseTaxPeriodStart } from "@/api/http/accounting/parse-expense-tax-period-start"
import { readExpenseJournal } from "@/api/http/accounting/read-expense-journal"
import { ExpenseTaxAdapter } from "@open-base/core/expense/expense/infrastructure/adapters/expense-tax.adapter"
import { IsCustomerVersionCurrent } from "@open-base/core/party/counterparty/interface/queries/is-customer-version-current"
import { IsPartyActive } from "@open-base/core/party/counterparty/interface/queries/is-party-active"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { expenseInputSchema } from "@/api/http/accounting/expense-input"
import { RecordExpense } from "@open-base/core/expense/expense/application/record-expense"
import { ExpenseRepository } from "@open-base/core/expense/expense/infrastructure/repositories/expense.repository"

const minor = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()
const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    min_minor: minor,
    max_minor: minor,
    counterparty_id: z.uuid().lowercase().optional(),
    employee_id: z.string().min(1).max(100).optional(),
    status: z.enum(["draft", "approved", "reimbursed", "voided", "discarded"]).optional(),
    scan_input_over: z.coerce.number().int().min(0).max(3650).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)
  .refine(
    (query) =>
      query.min_minor === undefined ||
      query.max_minor === undefined ||
      query.min_minor <= query.max_minor,
  )

// @authorization permission - 在籍と経費の参照権限を検査し、監査か精算の権限が無ければ本人の経費に限り、支払った日、金額、取引先で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("expense:read")
    const reads =
      actor.permissionKeys.has("expense:settle") || actor.permissionKeys.has("expense:audit")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const expenseRepository = new ExpenseRepository(context)
    const data = await expenseRepository.list(query, reads ? null : actor.accountId)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と経費の変更権限を検査し、下書きと訂正は本人に限り、承認と取消はSystemの本人以外の承認を求め、払い戻しの記録と取消は精算の権限を持つ本人以外に限り、同じ証憑の二重の申請をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", expenseInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const settling = command.change.type === "reimbursed" || command.change.type === "voided"
    const actor = await c.var.requireEmployedActor(
      settling ? "expense:settle" : "expense:write",
      "expense:read",
    )
    const type = command.change.type
    const drafting = type === "drafted" || type === "revised"
    const journal = type === "approved" || settling ? readExpenseJournal(c) : null
    if (drafting || (type === "approved" && journal)) {
      requireReadableFeature(c, actor, {
        key: "tax",
        message: "tax_reference_forbidden",
      })
    }
    const supplier = drafting ? command.payee.counterparty : null
    if (supplier) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, {
      ...actor,
      today: c.var.businessDateOf(actor.now.toISOString()),
    })
    const expenseRepository = new ExpenseRepository(context)
    const recordExpense = new RecordExpense(context, {
      expenseRepository,
      expenseTaxAdapter: new ExpenseTaxAdapter(context),
    })
    const allocations = await readCostAllocations(c, context, actor, {
      lines: drafting ? command.lines : [],
      on: command.spent_on,
    })
    const result = await recordExpense.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      employeeId: actor.employeeId,
      today: c.var.businessDateOf(actor.now.toISOString()),
      settles: actor.permissionKeys.has("expense:settle"),
      procedure: c.env.EXPENSE_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.EXPENSE_APPROVAL_PROCEDURE,
      }),
      taxPeriodMonths: c.env.EXPENSE_TAX_PERIOD_MONTHS,
      taxPeriodStart: parseExpenseTaxPeriodStart(c.env.EXPENSE_TAX_PERIOD_START),
      isSupplierActive:
        supplier !== null &&
        (await new IsPartyActive(context).execute({
          id: supplier.id,
          role: "supplier",
          date: command.spent_on,
        })),
      isSupplierCurrent:
        supplier !== null &&
        (await new IsCustomerVersionCurrent(context).execute({
          id: supplier.id,
          revision: supplier.revision,
          name: supplier.name,
        })),
      areProjectsKnown: allocations.areProjectsKnown,
      areOrganizationsActive: allocations.areOrganizationsActive,
      journal,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
