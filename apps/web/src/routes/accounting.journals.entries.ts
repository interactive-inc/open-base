import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { VerifyRequestApproval } from "@/api/http/verify-request-approval"
import { CalculateJournalTax } from "@open-base/core/accounting/journal/interface/queries/calculate-journal-tax"
import { IsCustomerVersionCurrent } from "@open-base/core/external/counterparty/interface/queries/is-customer-version-current"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { journalEntryInputSchema } from "@/api/http/accounting/journal-entry-input"
import { RecordJournalEntry } from "@open-base/core/accounting/journal/application/record-journal-entry"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

const amount = z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional()
const querySchema = catalogQuerySchema
  .safeExtend({
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    min_amount: amount,
    max_amount: amount,
    counterparty_id: z.uuid().optional(),
    status: z.enum(["draft", "posted", "discarded"]).optional(),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to)
  .refine(
    (query) =>
      query.min_amount === undefined ||
      query.max_amount === undefined ||
      query.min_amount <= query.max_amount,
  )

// @authorization permission - 在籍と仕訳の参照権限を検査し、取引の日付、金額、取引先で絞り込み、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("journal:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const journalEntryRepository = new JournalEntryRepository(context)
    const data = await journalEntryRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と仕訳の変更権限を検査し、計上はSystemの承認、取消の仕訳の計上は再認証も求め、締めた期間への計上をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", journalEntryInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("journal:write", "journal:read")
    const drafting = command.change.type === "drafted" || command.change.type === "revised"
    if (drafting && command.tax !== null) {
      requireReadableFeature(c, actor, {
        key: "tax",
        message: "tax_reference_forbidden",
      })
    }
    if (drafting && command.counterparty !== null) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "counterparty_reference_forbidden",
      })
    }
    const context = withRevisionAccess(c, actor)
    const journalEntryRepository = new JournalEntryRepository(context)
    const journalAccountRepository = new JournalAccountRepository(context)
    const journalPeriodRepository = new JournalPeriodRepository(context)
    const recordJournalEntry = new RecordJournalEntry(context, {
      journalEntryRepository,
      journalAccountRepository,
      journalPeriodRepository,
      approval: new VerifyRequestApproval(c),
      calculateJournalTax: new CalculateJournalTax(context),
      isCustomerVersionCurrent: new IsCustomerVersionCurrent(context),
    })
    const result = await recordJournalEntry.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.JOURNAL_APPROVAL_PROCEDURE,
      at: actor.now,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
