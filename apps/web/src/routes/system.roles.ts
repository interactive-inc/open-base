/** /system/roles */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import {
  SystemForbiddenError,
  SystemIAMUnavailableError,
  SystemRoleConflictError,
  SystemRoleInvalidError,
} from "@/api/http/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { IamRoleEntity } from "@open-base/core/system/authorization/domain/entities/iam-role.entity"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-catalog.repository"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireRegisteredPermissions } from "@/api/http/system/require-registered-permissions"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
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

  await new SystemOperationGuard(context).check("iam:read")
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
        key: z
          .string()
          .min(3)
          .max(100)
          .regex(/^[a-z][a-z0-9_-]*(?::[a-z0-9][a-z0-9_-]*)+$/),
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
    const now = context.var.now()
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
    await requireRegisteredPermissions(context, role.permissionKeys)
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
    const auditEvent = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemIamRoleCreated" }).value,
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
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const systemRoleCatalogRepository = new SystemRoleCatalogRepository(context)
    const creation = await systemRoleCatalogRepository.create(
      context.var.userId,
      role,
      auditStatements,
      await new SystemOperationGuard(context).prepare("iam:write"),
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
