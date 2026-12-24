import { AuthorizeNotificationSender } from "@/api/http/notifications/authorize-notification-sender"
import { PublishEmployeeNotification } from "@/api/http/notifications/publish-employee-notification"
import { companyNotificationKindSchema } from "@/api/http/notifications/notification-kind.definition"
import { ApplicationError } from "@open-base/core/lib/errors"
import { UnauthorizedError } from "@/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { factory } from "@/api/http/factory"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"
import { codeSchema } from "@open-base/core/lib/validation/code.schema"
import { zEmployeeId } from "@/api/http/company/employee-id.schema"

/** 送った通知（POST /notifications）のレスポンス。 */
const zAppNotification = z.object({
  id: z.uuid().lowercase(),
  recipient_employee_id: zEmployeeId,
  source_domain: z.string(),
  source_id: z.number().nullable(),
  kind: z.enum([
    "task",
    "approval_request",
    "approval_result",
    "reminder",
    "announcement",
    "thanks",
  ]),
  title: z.string(),
  body: z.string().nullable(),
  is_read: z.boolean(),
  created_at: z.string(),
})

// @authorization permission notification:send - 送る人の権限を読み、保存と同じバッチで確かめ直す
/** POST /notifications — 権限を持つ役割が通知を作成する */
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator(
    "json",
    z.object({
      recipient_employee_code: codeSchema,
      kind: companyNotificationKindSchema.default("announcement"),
      title: z.string().min(1).max(200),
      body: z.string().max(5_000).optional(),
      source_domain: z.string().max(100).optional(),
      source_id: z.number().int().positive().safe().optional(),
    }),
  ),
  async (c) => {
    const body = c.req.valid("json")

    const session = c.var.session

    if (session === null) {
      throw new UnauthorizedError()
    }

    const authorizeSender = new AuthorizeNotificationSender(c)

    const sender = await authorizeSender.execute({
      authentication: c.var.bearerReadAuthentication,
      permissions: ["notification:send"],
    })

    if (sender instanceof ApplicationError) {
      throw toHttpException(sender)
    }

    const createdAt = c.env.NOW ?? new Date().toISOString()
    const sourceDomain = body.source_domain ?? "manual"
    const sourceId = body.source_id ?? null

    const result = await new PublishEmployeeNotification(sender).run({
      sender: session,
      recipientEmployeeCode: body.recipient_employee_code,
      kind: body.kind,
      title: body.title,
      body: body.body ?? null,
      sourceDomain,
      sourceId,
      createdAt: new Date(createdAt),
    })

    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }

    const responseBody = zAppNotification.parse({
      id: result.id,
      recipient_employee_id: result.recipientEmployeeId,
      source_domain: sourceDomain,
      source_id: sourceId,
      kind: body.kind,
      title: body.title,
      body: body.body ?? null,
      is_read: false,
      created_at: createdAt,
    })

    return c.json(responseBody, 201)
  },
)
