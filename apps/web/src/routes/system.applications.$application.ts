/** /system/applications/:application */
import { applicationAccessSchema } from "@/api/http/system/application-access.schema"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { ApplicationRepository } from "@open-base/core/system/authorization/infrastructure/repositories/application.repository"
import {
  SystemApplicationConflictError,
  SystemApplicationInvalidError,
  SystemApplicationNotFoundError,
  SystemForbiddenError,
  SystemIAMUnavailableError,
} from "@/api/http/system/errors"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { systemApplicationResponse } from "@/api/http/system/system-application-response"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission system:admin - 名前と権限の一覧を置き換え、渡さなかった権限を廃止にする
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator("param", z.object({ application: z.uuid().lowercase() }).strict()),
  zValidator(
    "json",
    z
      .object({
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
        expected_revision: z.number().int().min(1),
        reason: z.string().trim().min(1).max(200),
      })
      .strict(),
  ),
  async (context) => {
    if (!context.var.permissions.has("system:admin")) {
      throw new SystemForbiddenError()
    }
    const now = context.var.now()
    const body = context.req.valid("json")
    const repository = new ApplicationRepository(context)
    const current = await repository.find(context.req.valid("param").application)
    if (current instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (current === null) {
      throw new SystemApplicationNotFoundError()
    }
    if (current.revision !== body.expected_revision) {
      throw new SystemApplicationConflictError()
    }
    const changed = current.revise({
      access: body.access,
      name: body.name,
      permissions: body.permissions,
      at: now,
    })
    if (changed instanceof Error) {
      throw new SystemApplicationInvalidError(changed)
    }
    if (changed.conflictsWith(context.env)) {
      throw new SystemApplicationInvalidError()
    }
    const before = StableSystemAuditJsonValue.create(systemApplicationResponse(current))
    const after = StableSystemAuditJsonValue.create(systemApplicationResponse(changed))
    if (before === null || after === null || before instanceof Error || after instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const event = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemApplicationUpdated" }).value,
      targetType: "system:application",
      targetId: current.id,
      outcome: "succeeded",
      reasonCode: body.reason,
      authorizationJson: null,
      beforeJson: before.toString(),
      afterJson: after.toString(),
      metadataJson: null,
      occurredAt: now,
    })
    if (event instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const saved = await repository.update(
      context.var.userId,
      changed,
      new SystemAuditWriter(context).prepareAppend(event),
      body.access !== undefined,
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

    return context.json({ application: systemApplicationResponse(changed) }, 200)
  },
)
