import { createContext } from "@open-base/core/lib/database/create-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { iamRoleIdSchema } from "@open-base/core/system/authorization/lib/access/iam-role"
import { roleBindingIdSchema } from "@open-base/core/system/authorization/lib/access/role-binding"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { GrantSystemScopedRoleBindingWithEffectsAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/grant-system-scoped-role-binding-with-effects.adapter"
import { RevokeSystemScopedRoleBindingAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/revoke-system-scoped-role-binding.adapter"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import { SystemRoleBindingRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-binding.repository"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"

/** 他contextのeffectと同一transactionで、resource上のAccount roleを付与する。 */
export async function grantSystemScopedRoleBindingWithEffects(
  input: Readonly<{
    database: D1Database
    actorAccountId: string
    targetAccountId: string
    bindingId: string
    roleId: string
    resourceType: string
    resourceId: string
    requiredPermissionKey: string
    forbiddenPermissionKey: string
    now: Date
    effects: ReadonlyArray<D1PreparedStatement>
  }>,
): Promise<
  Readonly<{ bindingId: string; created: boolean }> | "forbidden" | "conflict" | "not_found" | Error
> {
  const actor = zAccountId.safeParse(input.actorAccountId)
  const target = zAccountId.safeParse(input.targetAccountId)
  const bindingId = roleBindingIdSchema.safeParse(input.bindingId)
  const roleId = iamRoleIdSchema.safeParse(input.roleId)
  if (
    !actor.success ||
    !target.success ||
    !bindingId.success ||
    !roleId.success ||
    actor.data === target.data ||
    !/^[a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)+$/.test(input.resourceType) ||
    input.resourceType.length > 100 ||
    input.resourceId.length < 1 ||
    input.resourceId.length > 255 ||
    input.requiredPermissionKey.length < 3 ||
    input.requiredPermissionKey.length > 100 ||
    input.forbiddenPermissionKey.length < 3 ||
    input.forbiddenPermissionKey.length > 100 ||
    !Number.isSafeInteger(input.now.getTime())
  ) {
    return "forbidden"
  }

  const context = createContext(input.database)
  const role = await new SystemRoleCatalogRepository(context).find(roleId.data)
  if (role instanceof Error) {
    return role
  }
  if (role === null) {
    return "not_found"
  }
  if (!role.acceptsBindingResource(input.resourceType)) {
    return "conflict"
  }
  if (role.permissionKeys.includes(input.forbiddenPermissionKey)) {
    return "forbidden"
  }

  const allowed = await RevokeSystemScopedRoleBindingAdapter.canActorManage({
    database: input.database,
    actorAccountId: actor.data,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    requiredPermissionKey: input.requiredPermissionKey,
    targetRoleId: role.id,
  })
  if (allowed instanceof Error) {
    return allowed
  }
  if (!allowed) {
    return "forbidden"
  }

  const all = await new SystemRoleBindingRepository(context).findMany(target.data)
  if (all instanceof Error) {
    return all
  }
  const current = all.filter(
    (binding) =>
      binding.revokedAt === null &&
      binding.resource?.type === input.resourceType &&
      binding.resource.id === input.resourceId,
  )
  if (current.some((binding) => binding.roleId !== role.id) || current.length > 1) {
    return "conflict"
  }
  const existing = current[0] ?? null

  const auditStatements: D1PreparedStatement[] = []
  if (existing === null) {
    const after = StableSystemAuditJsonValue.create({
      account_id: target.data,
      role_id: role.id,
      resource: { type: input.resourceType, id: input.resourceId },
    })
    if (after instanceof Error) {
      return after
    }
    const audit = createAuditEvent(context.var.uuid(), {
      actorAccountId: actor.data,
      action: SYSTEM_AUDIT_ACTIONS.systemIamRoleBindingCreated,
      targetType: "system:role-binding",
      targetId: bindingId.data,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: after?.toString() ?? null,
      metadataJson: null,
      occurredAt: input.now,
    })
    if (audit instanceof Error) {
      return audit
    }
    auditStatements.push(...new SystemAuditEventRepository(context).prepareAppend(audit))
  }

  return new GrantSystemScopedRoleBindingWithEffectsAdapter(context).execute({
    actorAccountId: actor.data,
    targetAccountId: target.data,
    bindingId: existing?.id ?? bindingId.data,
    roleId: role.id,
    resourceType: input.resourceType,
    resourceId: input.resourceId,
    requiredPermissionKey: input.requiredPermissionKey,
    forbiddenPermissionKey: input.forbiddenPermissionKey,
    now: input.now,
    existing: existing !== null,
    effects: input.effects,
    auditStatements,
  })
}
