import { EvaluateSystemAccessService } from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"
import { SystemResourceScopeKeyService } from "@open-base/core/system/authorization/domain/services/system-resource-scope-key.service"
import type { RoleBindingResource } from "@open-base/core/system/authorization/lib/access/role-binding"

const evaluateSystemAccessService = new EvaluateSystemAccessService()
const systemResourceScopeKeyService = new SystemResourceScopeKeyService()

export type SystemOperationAuthorizationContext = Readonly<{
  scopedPermissionKeys?: ReadonlyMap<string, ReadonlySet<string>>
  resource?: RoleBindingResource | null
  field?: string | null
  allowedFields?: ReadonlySet<string> | null
  purpose?: string | null
  allowedPurposes?: ReadonlySet<string> | null
  validFrom?: Date | null
  validUntil?: Date | null
  authorityEvidence?: Readonly<{
    context: string
    kind: string
    id: string
    version: string
  }> | null
  authorityRequired?: boolean
  separationOfDutiesSatisfied?: boolean
}>

/** HTTP操作をcanonical System policyのfail-closed既定値で評価する。 */
export function authorizeSystemOperation(
  permissionKeys: ReadonlySet<string>,
  requiredPermission: string,
  evaluatedAt: Date,
  authorization: SystemOperationAuthorizationContext = {},
): boolean {
  const resource = authorization.resource ?? null
  return evaluateSystemAccessService.evaluate({
    permissionKeys,
    scopedPermissionKeys: authorization.scopedPermissionKeys ?? new Map(),
    requiredPermission,
    resourceScope: resource === null ? null : systemResourceScopeKeyService.create(resource),
    field: authorization.field ?? null,
    allowedFields: authorization.allowedFields ?? null,
    purpose: authorization.purpose ?? null,
    allowedPurposes: authorization.allowedPurposes ?? null,
    validFrom: authorization.validFrom ?? null,
    validUntil: authorization.validUntil ?? null,
    evaluatedAt,
    authorityEvidence: authorization.authorityEvidence ?? null,
    authorityRequired: authorization.authorityRequired ?? false,
    separationOfDutiesSatisfied: authorization.separationOfDutiesSatisfied ?? true,
  }).allowed
}
