import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareJournalActor } from "@/api/http/prepare-journal-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { verifySystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { journalPeriodCommandSchema } from "@open-base/core/accounting/journal/domain/period-command"
import { saveJournalPeriod } from "@open-base/core/accounting/journal/application/save-journal-period"
import { JournalPeriodRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-period.repository"

const factory = createFactory<HonoEnv>()

// @authorization permission - 在籍と仕訳の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", catalogQuerySchema),
  async (c) => {
    const actor = await prepareJournalActor(c, "journal:read")
    const query = c.req.valid("query")
    const data = await new JournalPeriodRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と締めの権限を検査し、締めと解除の確定は本人以外のSystemの承認と直前の再認証を求める
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", journalPeriodCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareJournalActor(c, "journal:close")
    if (command.change.type === "closed" || command.change.type === "reopened")
      await verifySystemStepUp(c)
    const result = await saveJournalPeriod(
      new JournalPeriodRepository(actor),
      command,
      key.data,
      actor,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
