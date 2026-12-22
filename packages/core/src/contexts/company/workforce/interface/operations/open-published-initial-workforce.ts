import type { Context } from "@open-base/core/lib/database/execution-context"
import { PublishedInitialWorkforceAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/published-initial-workforce.adapter"

export type PublishedInitialWorkforcePort = Readonly<{
  prepare: PublishedInitialWorkforceAdapter["prepare"]
}>

export const OpenPublishedInitialWorkforce: new (c: Context) => PublishedInitialWorkforcePort =
  PublishedInitialWorkforceAdapter
