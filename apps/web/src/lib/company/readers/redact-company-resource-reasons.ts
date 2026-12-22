import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CompanyChangeRecordEntity } from "@open-base/core/company/revision/domain/entities/company-change-record.entity"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"

const personnelTypes = [
  "person",
  "employee",
  "employment",
  "assignment",
  "reporting-relation",
  "grade-assignment",
  "office-assignment",
  "responsibility-assignment",
  "collective-body-membership",
  "organizational-authority",
  "account-employee-link",
  "personnel-action",
]

/** 資源の閲覧範囲は保ち、人事を含む操作の理由文を労務閲覧・編集資格または本人に限定する。 */
export async function redactCompanyResourceReasons(props: {
  database: D1Database
  organizationId: string
  actor: CompanyActorValue
  changes: ReadonlyArray<CompanyChangeRecordEntity>
}) {
  const { actor, changes } = props
  if (
    changes.length === 0 ||
    actor.hasPermission("employee:attributes:read") ||
    actor.hasPermission("employee:write")
  ) {
    return changes
  }
  // ページ外も含む操作の全対象を調べ、人事資源の当該版がすべて本人のものかを照合する。ほかの職員が 1 人でも含まれれば伏せる。
  const employeeId = actor.employeeId
  const rows = await toD1Statement(
    props.database,
    sql`SELECT r.command_id, min(coalesce(${employeeId} IS NOT NULL AND (
          (r.resource_type = 'employee' AND r.resource_id = ${employeeId})
          OR json_extract(r.attributes_json, '$.employeeId') = ${employeeId}
          OR (r.resource_type = 'responsibility-assignment'
            AND json_extract(r.attributes_json, '$.holderType') = 'employee'
            AND json_extract(r.attributes_json, '$.holderId') = ${employeeId})
          OR (r.resource_type = 'person' AND EXISTS (
            SELECT 1 FROM company_resource_revisions e
            WHERE e.organization_id = r.organization_id AND e.resource_type = 'employee'
              AND e.resource_id = ${employeeId} AND json_extract(e.attributes_json, '$.personId') = r.resource_id
              AND e.revision = (SELECT max(prior.revision) FROM company_resource_revisions prior
                WHERE prior.organization_id = r.organization_id AND prior.resource_type = 'employee'
                  AND prior.resource_id = ${employeeId} AND prior.organization_revision <= r.organization_revision)))
        ), 0)) AS is_own
        FROM json_each(${JSON.stringify([...new Set(changes.map((change) => change.command_id))])}) command
        JOIN company_resource_revisions r
          ON r.organization_id = ${props.organizationId} AND r.command_id = command.value
        WHERE r.resource_type IN (SELECT value FROM json_each(${JSON.stringify(personnelTypes)}))
        GROUP BY r.command_id`,
  ).all<{ command_id: string; is_own: number }>()
  const restricted = new Set(
    rows.results.filter((row) => row.is_own !== 1).map((row) => row.command_id),
  )
  return changes.map((change) => ({
    organization_revision: change.organization_revision,
    resource_type: change.resource_type,
    resource_id: change.resource_id,
    revision: change.revision,
    command_id: change.command_id,
    actor_account_id: change.actor_account_id,
    evidence_references: change.evidence_references,
    corrects_revision: change.corrects_revision,
    state: change.state,
    effective_from: change.effective_from,
    effective_to: change.effective_to,
    recorded_at: change.recorded_at,
    reason: restricted.has(change.command_id) ? null : change.reason,
  }))
}
