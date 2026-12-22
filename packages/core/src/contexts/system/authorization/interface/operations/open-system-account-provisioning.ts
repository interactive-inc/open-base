import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAccountProvisioningAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/identity/system-account-provisioning.adapter"

export type SystemAccountProvisioningPort = Readonly<{
  readonly canGrantInitialRole: SystemAccountProvisioningAdapter["canGrantInitialRole"]
  readonly prepare: SystemAccountProvisioningAdapter["prepare"]
}>

export const OpenSystemAccountProvisioning: new (c: Context) => SystemAccountProvisioningPort =
  SystemAccountProvisioningAdapter
