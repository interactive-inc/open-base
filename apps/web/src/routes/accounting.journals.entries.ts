import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareJournalActor } from "@/api/http/prepare-journal-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { verifySystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { journalEntryCommandSchema } from "@open-base/core/accounting/journal/domain/entry-command"
import { saveJournalEntry } from "@open-base/core/accounting/journal/application/save-journal-entry"
import { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { JournalEntryRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-entry.repository"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

const factory = createFactory<HonoEnv>()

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
    const actor = await prepareJournalActor(c, "journal:read")
    const query = c.req.valid("query")
    const data = await new JournalEntryRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と仕訳の変更権限を検査し、計上はSystemの承認、取消の仕訳の計上は再認証も求め、締めた期間への計上をデータベースでも拒否する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", journalEntryCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareJournalActor(c, "journal:write")
    if (command.change.type === "posted" && command.corrects?.kind === "reversal")
      await verifySystemStepUp(c)
    const store = {
      entries: new JournalEntryRepository(actor),
      accounts: new JournalAccountRepository(actor),
      periods: new JournalPeriodRepository(actor),
    }
    const result = await saveJournalEntry(store, command, key.data, actor)
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
