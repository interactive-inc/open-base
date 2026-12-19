import { SystemRoleCatalogRepository } from "@open-base/core/system/authorization/infrastructure/repositories/iam/system-role-catalog.repository"

export type RoleDirectoryPort = Pick<SystemRoleCatalogRepository, "findMany">

export function openRoleDirectory(
  ...args: ConstructorParameters<typeof SystemRoleCatalogRepository>
): RoleDirectoryPort {
  const target = new SystemRoleCatalogRepository(...args)
  return Object.freeze({
    findMany: target.findMany.bind(target),
  })
}
