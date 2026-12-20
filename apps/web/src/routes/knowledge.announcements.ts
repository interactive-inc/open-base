import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareAnnouncementActor } from "@/api/http/prepare-announcement-actor"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { announcementCommandSchema } from "@open-base/core/knowledge/announcement/domain/announcement-command"
import { saveAnnouncement } from "@open-base/core/knowledge/announcement/application/save-announcement"
import { AnnouncementRepository } from "@open-base/core/knowledge/announcement/infrastructure/repositories/announcement.repository"

const factory = createFactory<HonoEnv>()

const querySchema = catalogQuerySchema.safeExtend({
  pending: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
})

// @authorization permission - 在籍と告知の参照権限を検査し、管理の権限が無ければ自分が対象者の掲載中の告知の最新版に限り、対象者の一覧と対象の指定を返さず、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareAnnouncementActor(c, "announcement:read")
    const query = c.req.valid("query")
    const data = await new AnnouncementRepository(actor).list(query, {
      employeeId: actor.employeeId,
      manages: actor.manages,
      today: actor.today,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と告知の管理権限を検査し、掲載するときは対象者を掲載した日の在籍と主務の組織で解決して版に固定し、通知を版の追記と同じバッチで送る
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", announcementCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareAnnouncementActor(c, "announcement:write")
    const result = await saveAnnouncement(
      new AnnouncementRepository(actor),
      command,
      key.data,
      actor.announcement,
    )
    if (typeof result === "string") throw new HTTPException(409, { message: result })
    return c.json(result)
  },
)
