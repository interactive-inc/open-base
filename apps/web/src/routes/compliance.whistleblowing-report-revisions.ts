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
import { whistleblowingReportRevisionSchema } from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { changeWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/change-whistleblowing-report"
import { WhistleblowingReportRevisionRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report-revision.repository"

const factory = createFactory<HonoEnv>()

// @authorization owner - 受諾した担当者の指定を持つ在籍の人の本人だけが受け持つ種類の通報の状態の版を足し、読んだ版を同じバッチで確かめ、識別子と版を通報の監査に残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", whistleblowingReportRevisionSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const handler = await prepareWhistleblowingHandler(c, "revised", command.id)
    const result = await changeWhistleblowingReport(
      { reports: new WhistleblowingReportRevisionRepository(handler) },
      command,
      key.data,
      handler,
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
