import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { alcoholDetectorInputSchema } from "@/api/http/safety/alcohol-detector-input"
import { RecordAlcoholDetector } from "@open-base/core/safety/driving/application/record-alcohol-detector"
import { AlcoholDetectorRepository } from "@open-base/core/safety/driving/infrastructure/repositories/alcohol-detector.repository"

/** 記録の識別子と置き場所で絞る。管理の名前では検索しない。 */
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    home_base: z.string().trim().min(1).max(200).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と安全運転の記録の参照権限を検査し、返す前に読んだ識別子と版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("driving:read")
    const context = withRevisionAccess(c, actor)
    const alcoholDetectorRepository = new AlcoholDetectorRepository(context)
    const query = c.req.valid("query")
    const data = await alcoholDetectorRepository.list({
      id: query.id,
      homeBase: query.home_base,
      history: query.history,
      offset: query.offset,
      limit: query.limit,
    })
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と安全運転の記録の変更権限を検査し、検知器の版を足す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", alcoholDetectorInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("driving:write", "driving:read")
    const context = withRevisionAccess(c, actor)
    const alcoholDetectorRepository = new AlcoholDetectorRepository(context)
    const recordAlcoholDetector = new RecordAlcoholDetector(context, {
      detectorsRepository: alcoholDetectorRepository,
    })
    const result = await recordAlcoholDetector.execute({
      ...command,
      key: key.data,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
