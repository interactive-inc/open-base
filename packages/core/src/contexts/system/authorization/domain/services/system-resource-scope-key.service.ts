import type { RoleBindingResource } from "@open-base/core/system/authorization/lib/access/role-binding"

export class SystemResourceScopeKeyService {
  /** Role Bindingのresource組を衝突しないcanonical scope keyへ変換する。 */
  create(resource: RoleBindingResource): string {
    return JSON.stringify([resource.type, resource.id])
  }
}
