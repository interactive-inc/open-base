import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemD1AuthorizedExecutionAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/system-d1-authorized-execution.adapter"

export type AuthorizedExecutionPort = Readonly<{
  readonly execute: SystemD1AuthorizedExecutionAdapter["execute"]
}>

export const OpenAuthorizedExecution: new (c: Context) => AuthorizedExecutionPort =
  SystemD1AuthorizedExecutionAdapter
