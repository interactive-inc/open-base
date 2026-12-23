import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { VerifyRequestApproval } from "@/api/http/verify-request-approval"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { journalPeriodInputSchema } from "@/api/http/accounting/journal-period-input"
import { RecordJournalPeriod } from "@open-base/core/accounting/journal/application/record-journal-period"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

// @authorization permission - 在籍と仕訳の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("journal:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const journalPeriodRepository = new JournalPeriodRepository(context)
    const data = await journalPeriodRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と締めの権限を検査し、締めと解除の確定は本人以外のSystemの承認と直前の再認証を求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", journalPeriodInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("journal:close", "journal:read")
    const context = withRevisionAccess(c, actor)
    const journalPeriodRepository = new JournalPeriodRepository(context)
    const recordJournalPeriod = new RecordJournalPeriod(context, {
      journalPeriodRepository,
      approval: new VerifyRequestApproval(c),
    })
    const result = await recordJournalPeriod.execute({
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
