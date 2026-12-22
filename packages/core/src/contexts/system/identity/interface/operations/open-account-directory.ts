import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccountRepository } from "@open-base/core/system/identity/infrastructure/repositories/auth/system-account.repository"

export type AccountDirectoryPort = Readonly<{
  readonly find: SystemAccountRepository["find"]
  readonly findMany: SystemAccountRepository["findMany"]
}>

export const OpenAccountDirectory: new (c: Context) => AccountDirectoryPort =
  SystemAccountRepository
