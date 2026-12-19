import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"

export type AccountDirectoryPort = Pick<SystemAccountRepository, "find" | "findMany">

export function openAccountDirectory(
  ...args: ConstructorParameters<typeof SystemAccountRepository>
): AccountDirectoryPort {
  const target = new SystemAccountRepository(...args)
  return Object.freeze({
    find: target.find.bind(target),
    findMany: target.findMany.bind(target),
  })
}
