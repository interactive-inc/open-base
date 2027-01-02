import { SystemAttachmentPreservationHttpError } from "@/api/http/system/errors"
import { CreateAttachmentPreservation } from "@open-base/core/attachment/attachment/application/create-attachment-preservation"
import { attachmentPreservationInputSchema } from "@/api/http/system/attachment-preservation-input"
import { AttachmentPreservationRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment-preservation.repository"
import { requireAttachmentPreservationAccess } from "@/api/http/system/require-attachment-preservation-access"
import { toAttachmentPreservationHttpFailure } from "@/api/http/system/to-attachment-preservation-http-failure"
import { attachmentPreservationSchema } from "@/api/http/system/attachment-preservation.schema"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const attachmentPreservationResponseSchema = z.strictObject({
  preservation: attachmentPreservationSchema,
  replayed: z.boolean(),
})

const attachmentPreservationListResponseSchema = z.strictObject({
  preservations: z.array(attachmentPreservationSchema).max(100),
  next_cursor: z.uuid().lowercase().nullable(),
})

const parameters = z.strictObject({ attachmentId: z.string().min(1).max(64) })

// @authorization permission system:admin - 人の現在の権限で保全と解除の記録を読む
export const GET = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  zValidator("param", parameters),
  zValidator(
    "query",
    z.strictObject({
      cursor: z.uuid().lowercase().optional(),
      limit: z.coerce.number().int().min(1).max(100).default(50),
    }),
  ),
  async (context) => {
    const access = await requireAttachmentPreservationAccess(context, {
      now: context.var.now(),
      stepUpToken: null,
    })
    const query = context.req.valid("query")
    const attachmentPreservationRepository = new AttachmentPreservationRepository(access)
    const records = await attachmentPreservationRepository.findMany(
      context.req.valid("param").attachmentId,
      query.cursor ?? "",
      query.limit + 1,
    )
    if (records instanceof Error) {
      throw new SystemAttachmentPreservationHttpError(toAttachmentPreservationHttpFailure(records))
    }
    const page = records.slice(0, query.limit)
    return context.json(
      attachmentPreservationListResponseSchema.parse({
        preservations: page,
        next_cursor: records.length > query.limit ? (page.at(-1)?.id ?? null) : null,
      }),
      200,
    )
  },
)

// @authorization permission system:admin - 人の再認証と現在の権限を確認し、内容を固定した添付を保全する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", parameters),
  zValidator("json", attachmentPreservationInputSchema),
  async (context) => {
    const now = context.var.now()
    const access = await requireAttachmentPreservationAccess(context, {
      now,
      stepUpToken: context.req.header("x-system-step-up") ?? "",
    })
    const preservations = new AttachmentPreservationRepository(access)
    const service = new CreateAttachmentPreservation(access, { preservations })
    const result = await service.execute({
      ...context.req.valid("json"),
      attachmentId: context.req.valid("param").attachmentId,
      actorAccountId: context.var.userId,
      now,
    })
    if (result instanceof Error) {
      throw new SystemAttachmentPreservationHttpError(toAttachmentPreservationHttpFailure(result))
    }
    return context.json(
      attachmentPreservationResponseSchema.parse({
        preservation: result.preservation,
        replayed: result.kind === "replayed",
      }),
      result.kind === "created" ? 201 : 200,
    )
  },
)
