/** /system/roles */
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  SystemForbiddenError,
  SystemIAMUnavailableError,
  SystemInvalidSessionError,
  SystemRoleConflictError,
  SystemRoleInvalidError,
} from "@/lib/system/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { iamRoleKeySchema } from "@open-base/core/system/authorization/lib/access/iam-role"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"
import { authenticateSystemAccessToken } from "@/lib/system/middlewares/authenticate-system-access-token"
import { requireSystemStepUp } from "@/lib/system/middlewares/require-system-step-up"
import { systemFactory } from "@/lib/system/request-environment/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission iam:read - namespaced permissionを持つSystem Roleだけを読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }
  const systemRoleCatalogRepository = new SystemRoleCatalogRepository(context)
  const roles = await systemRoleCatalogRepository.findMany()
  if (roles instanceof Error) {
    throw new SystemIAMUnavailableError()
  }

  return context.json(
    {
      roles: roles.map((role) => ({
        id: role.id,
        key: role.key,
        kind: role.kind,
        resource_type: role.resourceType,
        name: role.name,
        description: role.description,
        permission_keys: role.permissionKeys,
        created_at: role.createdAt.toISOString(),
        updated_at: role.updatedAt.toISOString(),
      })),
      total: roles.length,
    },
    200,
  )
})

// @authorization permission iam:write - actorが保持しないpermissionをRoleへ追加できない
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "json",
    z
      .object({
        key: iamRoleKeySchema,
        name: z.string().min(1).max(100),
        resource_type: z.string().min(3).max(100).nullable().default(null),
        description: z.string().min(1).max(1000).nullable(),
        permission_keys: z
          .array(
            z
              .string()
              .min(3)
              .max(100)
              .regex(/^[a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)+$/),
          )
          .max(100),
      })
      .strict(),
  ),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const actorAccountId = zAccountId.safeParse(context.var.userId)
    const now = context.var.now()
    if (!actorAccountId.success) {
      throw new SystemInvalidSessionError()
    }
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIAMUnavailableError()
    }
    const body = context.req.valid("json")
    const role = IamRoleEntity.create({
      id: crypto.randomUUID(),
      key: body.key,
      kind: "custom",
      resourceType: body.resource_type,
      name: body.name,
      description: body.description,
      permissionKeys: [...body.permission_keys].sort(),
      createdAt: now,
      updatedAt: now,
    })
    if (role instanceof Error) {
      throw new SystemRoleInvalidError()
    }
    const afterJson = StableSystemAuditJsonValue.create({
      description: role.description,
      key: role.key,
      kind: role.kind,
      resource_type: role.resourceType,
      name: role.name,
      permission_keys: role.permissionKeys,
    })
    if (afterJson instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditEvent = createAuditEvent(context.var.uuid(), {
      actorAccountId: actorAccountId.data,
      action: SYSTEM_AUDIT_ACTIONS.systemIamRoleCreated,
      targetType: "system:iam-role",
      targetId: role.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditRepository = new SystemAuditEventRepository(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const systemRoleCatalogRepository = new SystemRoleCatalogRepository(context)
    const creation = await systemRoleCatalogRepository.create(
      actorAccountId.data,
      role,
      auditStatements,
    )
    if (creation instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (creation === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (creation === "conflict") {
      throw new SystemRoleConflictError()
    }

    return context.json(
      {
        id: role.id,
        key: role.key,
        kind: role.kind,
        resource_type: role.resourceType,
        name: role.name,
        description: role.description,
        permission_keys: role.permissionKeys,
        created_at: role.createdAt.toISOString(),
        updated_at: role.updatedAt.toISOString(),
      },
      201,
    )
  },
)
