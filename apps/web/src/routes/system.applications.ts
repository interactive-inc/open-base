/** /system/applications */
import { applicationAccessSchema } from "@/api/http/system/application-access.schema"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { ApplicationEntity } from "@open-base/core/system/authorization/domain/entities/application.entity"
import { ApplicationRepository } from "@open-base/core/system/authorization/infrastructure/repositories/application.repository"
import {
  SystemApplicationConflictError,
  SystemApplicationInvalidError,
  SystemForbiddenError,
  SystemIAMUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { systemApplicationResponse } from "@/api/http/system/system-application-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission iam:read - 登録したアプリと権限の名前だけを読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }
  const repository = new ApplicationRepository(context)
  const applications = await repository.findMany()
  if (applications instanceof Error) {
    throw new SystemIAMUnavailableError()
  }
  return context.json(
    {
      applications: applications.map((application) =>
        systemApplicationResponse(application, context.var.permissions.has("system:admin")),
      ),
    },
    200,
  )
})

// @authorization permission system:admin - 別に配備したアプリと、その権限の名前を登録する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "json",
    z
      .object({
        id: z.uuid().lowercase(),
        key: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
        name: z.string().trim().min(1).max(100),
        access: applicationAccessSchema.nullable().optional(),
        permissions: z
          .array(
            z
              .object({
                key: z
                  .string()
                  .max(100)
                  .regex(/^app(?::[a-z][a-z0-9_]*){2,}$/),
                description: z.string().trim().min(1).max(200),
              })
              .strict(),
          )
          .max(200),
      })
      .strict(),
  ),
  async (context) => {
    if (!context.var.permissions.has("system:admin")) {
      throw new SystemForbiddenError()
    }
    const now = context.var.now()
    const body = context.req.valid("json")
    const application = ApplicationEntity.create({
      id: body.id,
      key: body.key,
      name: body.name,
      access: body.access,
      permissions: body.permissions.map((permission) => ({ ...permission, retired: false })),
      revision: 1,
      createdAt: now,
      updatedAt: now,
    })
    if (application instanceof Error) {
      throw new SystemApplicationInvalidError(application)
    }
    if (application.conflictsWith(context.env)) {
      throw new SystemApplicationInvalidError()
    }
    const after = StableSystemAuditJsonValue.create(systemApplicationResponse(application))
    if (after === null || after instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemApplicationRegistered" }).value,
      targetType: "system:application",
      targetId: application.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const repository = new ApplicationRepository(context)
    const saved = await repository.create(
      context.var.userId,
      application,
      new SystemAuditWriter(context).prepareAppend(event),
    )
    if (saved instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (saved === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (saved === "conflict") {
      throw new SystemApplicationConflictError()
    }

    return context.json({ application: systemApplicationResponse(application) }, 201)
  },
)
