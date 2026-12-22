import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPrincipalRepository } from "@open-base/core/system/identity/infrastructure/repositories/iam/system-principal.repository"

export type PrincipalDirectoryPort = Readonly<{
  readonly find: SystemPrincipalRepository["find"]
  readonly findMany: SystemPrincipalRepository["findMany"]
}>

export const OpenPrincipalDirectory: new (c: Context) => PrincipalDirectoryPort =
  SystemPrincipalRepository
