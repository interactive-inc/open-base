import { systemAuditedRoutes, systemPreDatabaseRoutes, systemPublicRoutes } from "@/routes/system"

/** composition rootへ認証phaseごとのHTTP経路を提供する。 */
export function readSystemHttpRoutes() {
  return {
    systemAuditedRoutes,
    systemPreDatabaseRoutes,
    systemPublicRoutes,
  }
}
