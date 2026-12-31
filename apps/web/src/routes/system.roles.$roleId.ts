/** /system/roles/:roleId */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import {
  SystemForbiddenError,
  SystemIAMUnavailableError,
  SystemManagedRoleImmutableError,
  SystemRoleConflictError,
  SystemRoleGrantsRolesError,
  SystemRoleInUseError,
  SystemRoleInvalidError,
  SystemRoleNotFoundError,
} from "@/api/http/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-catalog.repository"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireRegisteredPermissions } from "@/api/http/system/require-registered-permissions"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

// @authorization permission iam:read - 一つのSystem Roleをpermission集合付きで読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }
  const roleId = context.req.param("roleId")
  if (!IamRoleIdValue.isValid(roleId)) {
    throw new SystemRoleNotFoundError()
  }
  const systemRoleCatalogRepository = new SystemRoleCatalogRepository(context)
  const role = await systemRoleCatalogRepository.find(roleId)
  if (role instanceof Error) {
    throw new SystemIAMUnavailableError()
  }
  await new SystemOperationGuard(context).check("iam:read")
  if (role === null) {
    throw new SystemRoleNotFoundError()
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
    200,
  )
})

// @authorization permission iam:write - managed Role不変・permission昇格・last-rootを検査する
export const PATCH = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "json",
    z
      .object({
        name: z.string().min(1).max(100),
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
    const roleId = context.req.param("roleId")
    if (!IamRoleIdValue.isValid(roleId)) {
      throw new SystemRoleNotFoundError()
    }
    const repository = new SystemRoleCatalogRepository(context)
    const current = await repository.find(roleId)
    if (current instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (current === null) {
      throw new SystemRoleNotFoundError()
    }
    if (current.kind === "managed") {
      throw new SystemManagedRoleImmutableError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIAMUnavailableError()
    }
    const body = context.req.valid("json")
    const revised = current.revise({
      name: body.name,
      description: body.description,
      permissionKeys: [...body.permission_keys].sort(),
      at: now,
    })
    if (revised instanceof Error) {
      throw new SystemRoleInvalidError()
    }
    await requireRegisteredPermissions(
      context,
      revised.permissionKeys.filter((key) => !current.permissionKeys.includes(key)),
    )
    if (revised === current) {
      await new SystemOperationGuard(context).check("iam:write")
      return context.json(
        {
          id: current.id,
          key: current.key,
          kind: current.kind,
          resource_type: current.resourceType,
          name: current.name,
          description: current.description,
          permission_keys: current.permissionKeys,
          created_at: current.createdAt.toISOString(),
          updated_at: current.updatedAt.toISOString(),
        },
        200,
      )
    }
    const beforeJson = StableSystemAuditJsonValue.create({
      description: current.description,
      name: current.name,
      permission_keys: current.permissionKeys,
    })
    const afterJson = StableSystemAuditJsonValue.create({
      description: revised.description,
      name: revised.name,
      permission_keys: revised.permissionKeys,
    })
    if (beforeJson instanceof Error || afterJson instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditEvent = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemIamRoleUpdated" }).value,
      targetType: "system:iam-role",
      targetId: current.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: beforeJson?.toString() ?? null,
      afterJson: afterJson?.toString() ?? null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const guards = await new SystemOperationGuard(context).roleChange(revised)
    const update = await repository.update(
      context.var.userId,
      current,
      revised,
      auditStatements,
      guards.before,
      guards.after,
    )
    if (update instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (update === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (update === "managed_role") {
      throw new SystemManagedRoleImmutableError()
    }
    if (update === "conflict") {
      throw new SystemRoleConflictError()
    }
    if (update === "role_grants_roles") {
      throw new SystemRoleGrantsRolesError()
    }

    return context.json(
      {
        id: revised.id,
        key: revised.key,
        kind: revised.kind,
        resource_type: revised.resourceType,
        name: revised.name,
        description: revised.description,
        permission_keys: revised.permissionKeys,
        created_at: revised.createdAt.toISOString(),
        updated_at: revised.updatedAt.toISOString(),
      },
      200,
    )
  },
)

// @authorization permission iam:write - 一度でも付けたRoleとmanaged Roleは削除しない
export const DELETE = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const roleId = context.req.param("roleId")
    if (!IamRoleIdValue.isValid(roleId)) {
      throw new SystemRoleNotFoundError()
    }
    const repository = new SystemRoleCatalogRepository(context)
    const role = await repository.find(roleId)
    if (role instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (role === null) {
      throw new SystemRoleNotFoundError()
    }
    if (role.kind === "managed") {
      throw new SystemManagedRoleImmutableError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIAMUnavailableError()
    }
    const beforeJson = StableSystemAuditJsonValue.create({
      description: role.description,
      key: role.key,
      kind: role.kind,
      resource_type: role.resourceType,
      name: role.name,
      permission_keys: role.permissionKeys,
    })
    if (beforeJson instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditEvent = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemIamRoleDeleted" }).value,
      targetType: "system:iam-role",
      targetId: role.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: beforeJson?.toString() ?? null,
      afterJson: null,
      metadataJson: null,
      occurredAt: now,
    })
    if (auditEvent instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditRepository = new SystemAuditWriter(context)
    const auditStatements = auditRepository.prepareAppend(auditEvent)
    const deletion = await repository.delete(
      context.var.userId,
      role,
      auditStatements,
      await new SystemOperationGuard(context).prepare("iam:write"),
    )
    if (deletion instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (deletion === "forbidden") {
      throw new SystemForbiddenError()
    }
    if (deletion === "managed_role") {
      throw new SystemManagedRoleImmutableError()
    }
    if (deletion === "role_in_use") {
      throw new SystemRoleInUseError()
    }

    return context.body(null, 204)
  },
)
