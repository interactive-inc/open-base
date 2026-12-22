import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { WhistleblowingEntryValue } from "@open-base/core/compliance/whistleblowing/domain/values/whistleblowing-entry.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireWhistleblowingHandler } from "@/api/http/compliance/require-whistleblowing-handler"
import { AppendWhistleblowingEntry } from "@open-base/core/compliance/whistleblowing/application/append-whistleblowing-entry"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { WhistleblowingEntryRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけが受け持つ種類の通報に調査の経過、是正の措置、通報者への通知を追記し、訂正は同じ種類の記録を一度だけ指し、識別子を通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", WhistleblowingEntryValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireWhistleblowingHandler(c, "entry_appended", command.report_id)
    const context = withRevisionAccess(c, actor)
    const reportsRepository = new WhistleblowingReportRevisionRepository(context)
    const entriesRepository = new WhistleblowingEntryRepository(context)
    const appendWhistleblowingEntry = new AppendWhistleblowingEntry(context, {
      contents: actor.contents,
      reportsRepository,
      entriesRepository,
    })
    const result = await appendWhistleblowingEntry.execute({
      ...command,
      key: key.data,
      handler: actor.handler,
      decidedByHuman: actor.decidedByHuman,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
