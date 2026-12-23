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

// @authorization service - session を application service に渡して判定する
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

    const publishEmployeeNotification = new PublishEmployeeNotification(c)
    const result = await publishEmployeeNotification.run({
      session: session,
      recipientEmployeeCode: body.recipient_employee_code,
      kind: body.kind,
      title: body.title,
      body: body.body ?? null,
      sourceDomain: body.source_domain ?? "manual",
      sourceId: body.source_id ?? null,
      createdAt: c.env.NOW ?? new Date().toISOString(),
    })

    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }

    const responseBody = zAppNotification.parse({
      id: result.notification.id,
      recipient_employee_id: result.recipientEmployeeId,
      source_domain: result.notification.sourceDomain,
      source_id: result.notification.sourceId,
      kind: result.notification.kind,
      title: result.notification.title,
      body: result.notification.body,
      is_read: result.notification.isRead,
      created_at: result.notification.createdAt,
    })

    return c.json(responseBody, 201)
  },
)
