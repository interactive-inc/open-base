import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemServiceOperationAuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-service-operation-authorization.adapter"

export type SystemServiceOperationAuthorizationPort = Readonly<{
  readonly prepare: SystemServiceOperationAuthorizationAdapter["prepare"]
}>

export const OpenSystemServiceOperationAuthorization: new (
  c: Context,
) => SystemServiceOperationAuthorizationPort = SystemServiceOperationAuthorizationAdapter
