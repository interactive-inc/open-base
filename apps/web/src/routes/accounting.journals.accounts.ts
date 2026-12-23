import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { journalAccountInputSchema } from "@/api/http/accounting/journal-account-input"
import { RecordJournalAccount } from "@open-base/core/accounting/journal/application/record-journal-account"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"

// @authorization permission - 在籍と仕訳の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("journal:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const journalAccountRepository = new JournalAccountRepository(context)
    const data = await journalAccountRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と勘定科目の管理権限を検査し、番号の重複と使用中の取消をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", journalAccountInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("journal:chart", "journal:read")
    const context = withRevisionAccess(c, actor)
    const journalAccountRepository = new JournalAccountRepository(context)
    const recordJournalAccount = new RecordJournalAccount(context, {
      journalAccountRepository,
    })
    const result = await recordJournalAccount.execute({ ...command, key: key.data })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
