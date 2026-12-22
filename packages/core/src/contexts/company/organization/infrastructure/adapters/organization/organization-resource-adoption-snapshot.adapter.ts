import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationResourceAdoptionSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-resource-adoption-snapshot.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { sql, type SQL } from "drizzle-orm"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import {
  organizationChangeOperations,
  organizationUnitPeriodVersions,
  organizationUnits,
} from "@open-base/core/database/schema/company/organization/organization"
import { companyOrganizationResourceBindings } from "@open-base/core/database/schema/company/organization/resources"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 台帳の履歴と版を同じSQLで読み、保存直前にも同じsnapshotを検査する。 */
export class OrganizationResourceAdoptionSnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async find(
    organizationUnitId: string,
  ): Promise<OrganizationResourceAdoptionSnapshotValue | null | Error> {
    try {
      const row = await toD1Statement(this.c.env.DB, this.query(organizationUnitId)).first<{
        snapshot_json: string
      }>()

      return row === null
        ? null
        : OrganizationResourceAdoptionSnapshotValue.create(row.snapshot_json)
    } catch (cause) {
      return new Error("failed to read organization adoption snapshot", { cause })
    }
  }
  prepareGuard(snapshot: OrganizationResourceAdoptionSnapshotValue): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN coalesce((${this.query(snapshot.value.organizationUnit.id)}), '') = ${snapshot.sourceJson} THEN 1 ELSE json_extract('', '$') END`,
    )
  }
  private query(organizationUnitId: string): SQL {
    return sql`SELECT json_object(
      'organizationRevision', (SELECT revision FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID}),
      'lifecycleRevision', (SELECT revision FROM ${organizationLifecycleState} WHERE id = 1),
      'pendingOperations', (SELECT count(*) FROM ${organizationChangeOperations} WHERE status = 'PENDING'),
      'organizationUnit', json_object('id', unit.id, 'createdAt', unit.created_at),
      'bindingOrganizationId', (SELECT organization_id FROM ${companyOrganizationResourceBindings} WHERE organization_unit_id = unit.id),
      'periods', json((SELECT json_group_array(json(period_json)) FROM (
        SELECT json_object('periodId', period.period_id, 'revision', period.revision,
          'organizationUnitId', period.organization_unit_id, 'code', period.code, 'officialName', period.official_name,
          'kind', period.kind, 'parentOrganizationUnitId', period.parent_organization_unit_id,
          'startsOn', period.starts_on, 'endsOn', period.ends_on, 'isVoid', period.is_void,
          'recordedByActionId', period.recorded_by_action_id, 'recordedAt', period.recorded_at,
          'actorAccountId', operation.actor_account_id, 'reason', operation.reason,
          'evidenceReferencesJson', operation.evidence_references_json, 'requestFingerprint', operation.request_fingerprint) AS period_json
        FROM ${organizationUnitPeriodVersions} AS period
        LEFT JOIN ${organizationChangeOperations} AS operation ON operation.id = period.recorded_by_action_id
        WHERE period.organization_unit_id = unit.id ORDER BY period.period_id, period.revision
      )))
    ) AS snapshot_json FROM ${organizationUnits} AS unit WHERE unit.id = ${organizationUnitId}`
  }
}
