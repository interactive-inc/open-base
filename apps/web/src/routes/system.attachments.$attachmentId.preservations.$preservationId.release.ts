import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment-preservation.repository"
import { SystemAttachmentPreservationHttpError } from "@/api/http/system/errors"
import { ReleaseAttachmentPreservation } from "@open-base/core/system/attachment/application/release-attachment-preservation"
import { AttachmentPreservationAuthorizationAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-preservation-authorization.adapter"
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

// @authorization permission system:admin - 指定した削除停止だけを再認証した人が解除する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "param",
    z.strictObject({
      attachmentId: z.string().min(1).max(64),
      preservationId: z.uuid().lowercase(),
    }),
  ),
  zValidator(
    "json",
    z.strictObject({
      operationId: z.uuid().lowercase(),
      expectedRevision: z.literal(1),
      reason: z.string().trim().min(1).max(1000),
    }),
  ),
  async (context) => {
    const now = context.var.now()
    const authorization = new AttachmentPreservationAuthorizationAdapter(context)
    const proof = await authorization.authorize({
      accountId: context.var.userId,
      tokenVersion: context.var.accountTokenVersion,
      sessionFamilyId: context.var.accountSessionFamilyId ?? null,
      now,
      stepUpToken: context.req.header("x-system-step-up") ?? "",
    })
    if (proof instanceof Error || proof === "forbidden") {
      throw new SystemAttachmentPreservationHttpError(toAttachmentPreservationHttpFailure(proof))
    }
    const preservations = new AttachmentPreservationRepository(context)
    const service = new ReleaseAttachmentPreservation(context, {
      preservations,
    })
    const parameters = context.req.valid("param")
    const result = await service.execute({
      ...context.req.valid("json"),
      id: parameters.preservationId,
      attachmentId: parameters.attachmentId,
      actorAccountId: context.var.userId,
      authorization: { assertions: proof },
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
      200,
    )
  },
)
