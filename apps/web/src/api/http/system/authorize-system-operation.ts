import { EvaluateSystemAccessService } from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"
import { SystemResourceScopeKeyService } from "@open-base/core/system/authorization/domain/services/system-resource-scope-key.service"
import type { RoleBindingResource } from "@open-base/core/system/authorization/lib/role-binding"

const evaluateSystemAccessService = new EvaluateSystemAccessService()
const systemResourceScopeKeyService = new SystemResourceScopeKeyService()

/** HTTP操作をcanonical System policyのfail-closed既定値で評価する。 */
export function authorizeSystemOperation(
  permissionKeys: ReadonlySet<string>,
  requiredPermission: string,
  evaluatedAt: Date,
  scope: Readonly<{
    scopedPermissionKeys?: ReadonlyMap<string, ReadonlySet<string>>
    resource?: RoleBindingResource
  }> = {},
): boolean {
  return evaluateSystemAccessService.evaluate({
    permissionKeys,
    scopedPermissionKeys: scope.scopedPermissionKeys ?? new Map(),
    requiredPermission,
    resourceScope:
      scope.resource === undefined ? null : systemResourceScopeKeyService.create(scope.resource),
    field: null,
    allowedFields: null,
    purpose: null,
    allowedPurposes: null,
    validFrom: null,
    validUntil: null,
    evaluatedAt,
    authorityEvidence: null,
    authorityRequired: false,
    separationOfDutiesSatisfied: true,
  }).allowed
}
