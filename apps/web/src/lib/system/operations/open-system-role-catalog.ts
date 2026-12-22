import { createContext } from "@open-base/core/lib/database/execution-context"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"

/** namespaced permissionを束ねるSystem Roleの保存口を開く。 */
export function openSystemRoleCatalog(
  context: ConstructorParameters<typeof SystemRoleCatalogRepository>[0],
): SystemRoleCatalogRepository {
  return new SystemRoleCatalogRepository(createContext(context))
}
