import { EvaluateSystemAccessService } from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"
import { RoleBindingResourceValue } from "@open-base/core/system/authorization/domain/values/role-binding-resource.value"

const evaluateSystemAccessService = new EvaluateSystemAccessService()

/** HTTP操作をcanonical System policyのfail-closed既定値で評価する。 */
export function authorizeSystemOperation(
  permissionKeys: ReadonlySet<string>,
  requiredPermission: string,
  evaluatedAt: Date,
  scope: Readonly<{
    scopedPermissionKeys?: ReadonlyMap<string, ReadonlySet<string>>
    resource?: Readonly<{ type: string; id: string }>
  }> = {},
): boolean {
  return evaluateSystemAccessService.evaluate({
    permissionKeys,
    scopedPermissionKeys: scope.scopedPermissionKeys ?? new Map(),
    requiredPermission,
    resourceScope:
      scope.resource === undefined ? null : new RoleBindingResourceValue(scope.resource).scopeKey,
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
