import { SystemAttachmentPreservationHttpError } from "@/lib/system/errors"
import { ReleaseAttachmentPreservation } from "@open-base/core/system/attachment/application/attachments/release-attachment-preservation"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"
import { AttachmentPreservationAuthorizationAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-preservation-authorization.adapter"
import { toAttachmentPreservationHttpFailure } from "@/lib/system/attachments/to-attachment-preservation-http-failure"
import { attachmentPreservationResponseSchema } from "@/lib/system/http/attachment-preservation-response-schemas"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission system:admin - 指定した削除停止だけを再認証した人が解除する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "param",
    z.strictObject({ attachmentId: z.string().min(1).max(64), preservationId: z.uuid() }),
  ),
  zValidator(
    "json",
    z.strictObject({
      operationId: z.uuid(),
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
    if (proof instanceof Error || proof === "forbidden")
      throw new SystemAttachmentPreservationHttpError(toAttachmentPreservationHttpFailure(proof))
    const attachmentPreservationRepository = new AttachmentPreservationRepository(context)
    const service = new ReleaseAttachmentPreservation(context, {
      attachmentPreservationRepository,
      authorization: {
        assertions: proof,
      },
    })
    const parameters = context.req.valid("param")
    const result = await service.execute({
      ...context.req.valid("json"),
      id: parameters.preservationId,
      attachmentId: parameters.attachmentId,
      actorAccountId: context.var.userId,
      now,
    })
    if (result instanceof Error || typeof result === "string")
      throw new SystemAttachmentPreservationHttpError(toAttachmentPreservationHttpFailure(result))
    return context.json(
      attachmentPreservationResponseSchema.parse({
        preservation: result.preservation,
        replayed: result.kind === "replayed",
      }),
      200,
    )
  },
)
