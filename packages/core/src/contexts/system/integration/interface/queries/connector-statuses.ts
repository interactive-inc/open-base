import type { SystemDatabase } from "@open-base/core/lib/database/execution-context"
import { systemConnectors } from "@open-base/core/database/schema/system/integration/system-integration"

/** 失効をトークン照合と同じSQLで評価するための射影。 */
export function connectorStatuses(database: Pick<SystemDatabase, "select">) {
  return database
    .select({ id: systemConnectors.id, status: systemConnectors.status })
    .from(systemConnectors)
    .as("connector_statuses")
}
