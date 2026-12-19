import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareJournalActor } from "@/api/http/prepare-journal-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { journalAccountCommandSchema } from "@open-base/core/accounting/journal/domain/account-command"
import { saveJournalAccount } from "@open-base/core/accounting/journal/application/save-journal-account"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と仕訳の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareJournalActor(c, "journal:read")
    const query = c.req.valid("query")
    const data = await new JournalAccountRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と勘定科目の管理権限を検査し、番号の重複と使用中の取消をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", journalAccountCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareJournalActor(c, "journal:chart")
    const result = await saveJournalAccount(new JournalAccountRepository(actor), command, key.data)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
