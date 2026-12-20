import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  prepareWhistleblowingHandler,
  whistleblowingFailure,
} from "@/api/http/prepare-whistleblowing-actor"
import { whistleblowingEntrySchema } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { appendWhistleblowingEntry } from "@open-base/core/compliance/whistleblowing/application/append-whistleblowing-entry"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"
import { WhistleblowingEntryRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"

const factory = createFactory<HonoEnv>()

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけが受け持つ種類の通報に調査の経過、是正の措置、通報者への通知を追記し、訂正は同じ種類の記録を一度だけ指し、識別子を通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", whistleblowingEntrySchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const handler = await prepareWhistleblowingHandler(c, "entry_appended", command.report_id)
    const result = await appendWhistleblowingEntry(
      {
        reports: new WhistleblowingReportRevisionRepository(handler),
        entries: new WhistleblowingEntryRepository(handler),
      },
      command,
      key.data,
      handler,
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
