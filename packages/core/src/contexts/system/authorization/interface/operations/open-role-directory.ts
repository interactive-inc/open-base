import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"

type RoleDirectoryPort = Readonly<{
  readonly findMany: SystemRoleCatalogRepository["findMany"]
}>

export const OpenRoleDirectory: new (c: Context) => RoleDirectoryPort = SystemRoleCatalogRepository
