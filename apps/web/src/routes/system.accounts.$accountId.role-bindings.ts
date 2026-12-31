/** /system/accounts/:accountId/role-bindings */
import { SystemOperationGuard } from "@/api/http/system/system-operation-guard"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { RoleBindingAssignmentService } from "@open-base/core/system/authorization/domain/services/role-binding-assignment.service"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import {
  SystemAccountNotFoundError,
  SystemForbiddenError,
  SystemIAMUnavailableError,
  SystemRoleBindingConflictError,
  SystemRoleBindingInvalidError,
  SystemRoleNotFoundError,
  SystemSelfAssignmentForbiddenError,
} from "@/api/http/system/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { RoleBindingEntity } from "@open-base/core/system/authorization/domain/entities/role-binding.entity"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { SystemAccountCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-account-catalog.repository"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-catalog.repository"
import { ReadAccountRoleBindings } from "@open-base/core/system/authorization/interface/queries/read-account-role-bindings"
import { SystemRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/system-role-binding.repository"
import { authenticateSystemAccessToken } from "@/api/http/system/authenticate-system-access-token"
import { requireSystemStepUp } from "@/api/http/system/require-system-step-up"
import { systemFactory } from "@/api/http/system/system-factory"
import { zValidator } from "@hono/zod-validator"
import { z } from "zod"

const roleBindingAssignmentService = new RoleBindingAssignmentService()

// @authorization permission iam:read - Accountに付いたRole Bindingの履歴を、本人の分とグループの分の両方から読む
export const GET = systemFactory.createHandlers(authenticateSystemAccessToken, async (context) => {
  if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:read")) {
    throw new SystemForbiddenError()
  }
  const accountId = context.req.param("accountId")
  if (!AccountIdValue.isValid(accountId)) {
    throw new SystemAccountNotFoundError()
  }
  const systemAccountCatalogRepository = new SystemAccountCatalogRepository(context)
  const account = await systemAccountCatalogRepository.find(accountId)
  if (account instanceof Error) {
    throw new SystemIAMUnavailableError()
  }
  if (account === null) {
    await new SystemOperationGuard(context).check("iam:read")

    throw new SystemAccountNotFoundError()
  }
  const bindings = await new ReadAccountRoleBindings(context).execute({ accountId })
  if (bindings instanceof Error) {
    throw new SystemIAMUnavailableError()
  }

  await new SystemOperationGuard(context).check("iam:read")
  return context.json(
    {
      role_bindings: bindings.map((binding) => ({
        id: binding.id,
        account_id: binding.accountId,
        group_id: binding.groupId,
        role_id: binding.roleId,
        resource: binding.resource,
        created_at: binding.createdAt.toISOString(),
        revoked_at: binding.revokedAt?.toISOString() ?? null,
      })),
      total: bindings.length,
    },
    200,
  )
})

// @authorization permission iam:write - 自己付与とactor未保有permissionの付与を拒否する
export const POST = systemFactory.createHandlers(
  authenticateSystemAccessToken,
  requireSystemStepUp,
  zValidator(
    "json",
    z
      .object({
        role_id: z.string().min(1).max(255),
        resource: z
          .object({
            type: z
              .string()
              .min(3)
              .max(100)
              .regex(/^[a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)+$/),
            id: z.string().min(1).max(255),
          })
          .strict()
          .nullable(),
      })
      .strict(),
  ),
  async (context) => {
    if (!context.var.permissions.has("system:admin") && !context.var.permissions.has("iam:write")) {
      throw new SystemForbiddenError()
    }
    const targetAccountId = context.req.param("accountId")
    if (!AccountIdValue.isValid(targetAccountId)) {
      throw new SystemAccountNotFoundError()
    }
    if (roleBindingAssignmentService.isSelfAssignment(context.var.userId, targetAccountId)) {
      throw new SystemSelfAssignmentForbiddenError()
    }
    const body = context.req.valid("json")
    const roleId = body.role_id
    if (!IamRoleIdValue.isValid(roleId)) {
      throw new SystemRoleNotFoundError()
    }
    const systemRoleCatalogRepository = new SystemRoleCatalogRepository(context)
    const role = await systemRoleCatalogRepository.find(roleId)
    if (role instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    if (role === null) {
      throw new SystemRoleNotFoundError()
    }
    if (!role.acceptsBindingResource(body.resource?.type ?? null)) {
      throw new SystemRoleBindingInvalidError()
    }
    const now = context.var.now()
    if (!Number.isSafeInteger(now.getTime())) {
      throw new SystemIAMUnavailableError()
    }
    const binding = RoleBindingEntity.create({
      id: crypto.randomUUID(),
      accountId: targetAccountId,
      roleId: role.id,
      resource: body.resource,
      createdAt: now,
      revokedAt: null,
    })
    if (binding instanceof Error) {
      throw new SystemRoleBindingInvalidError()
    }
    const afterJson = StableSystemAuditJsonValue.create({
      account_id: binding.accountId,
      resource:
        binding.resource === null ? null : { id: binding.resource.id, type: binding.resource.type },
      role_id: binding.roleId,
    })
    if (afterJson instanceof Error) {
      throw new SystemIAMUnavailableError()
    }
    const auditEvent = SystemAuditEventValue.create(context.var.uuid(), {
      actorAccountId: context.var.userId,
      action: new SystemAuditActionValue({ name: "systemIamRoleBindingCreated" }).value,
      targetType: "system:role-binding",
      targetId: binding.id,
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
    const systemRoleBindingRepository = new SystemRoleBindingRepository(context)
    const creation = await systemRoleBindingRepository.create(
      context.var.userId,
      role,
      binding,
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
      throw new SystemRoleBindingConflictError()
    }

    return context.json(
      {
        id: binding.id,
        account_id: binding.accountId,
        role_id: binding.roleId,
        resource:
          binding.resource === null
            ? null
            : { type: binding.resource.type, id: binding.resource.id },
        created_at: binding.createdAt.toISOString(),
        revoked_at: null,
      },
      201,
    )
  },
)
