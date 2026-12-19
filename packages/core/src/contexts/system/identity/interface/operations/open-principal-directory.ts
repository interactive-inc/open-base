import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-principal.repository"

export type PrincipalDirectoryPort = Pick<SystemPrincipalRepository, "find" | "findMany">

export function openPrincipalDirectory(
  ...args: ConstructorParameters<typeof SystemPrincipalRepository>
): PrincipalDirectoryPort {
  const target = new SystemPrincipalRepository(...args)
  return Object.freeze({
    find: target.find.bind(target),
    findMany: target.findMany.bind(target),
  })
}
