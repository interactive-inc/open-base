import type { Context } from "@open-base/core/lib/database/execution-context"
import { ResponsibilityResourceAdoptionSnapshotValue } from "@open-base/core/company/organization/domain/values/responsibility-resource-adoption-snapshot.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { sql, type SQL } from "drizzle-orm"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import {
  organizationChangeOperations,
  organizationResponsibilityPeriodVersions,
} from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 移行の確認と保存直前の検査に同じ責務履歴のSQLを使う。 */
export class ResponsibilityResourceAdoptionSnapshotAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(
    employeeId: string,
  ): Promise<ResponsibilityResourceAdoptionSnapshotValue | null | Error> {
    try {
      const row = await toD1Statement(this.c.env.DB, this.query(employeeId)).first<{
        snapshot_json: string
      }>()

      return row === null
        ? null
        : ResponsibilityResourceAdoptionSnapshotValue.create(row.snapshot_json)
    } catch (cause) {
      return new Error("failed to read responsibility adoption snapshot", { cause })
    }
  }

  prepareGuard(snapshot: ResponsibilityResourceAdoptionSnapshotValue): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN coalesce((${this.query(snapshot.value.employeeId)}), '') = ${snapshot.sourceJson} THEN 1 ELSE json_extract('', '$') END`,
    )
  }

  private query(employeeId: string): SQL {
    return sql`SELECT json_object(
      'employeeId', employee.id,
      'organizationRevision', (SELECT revision FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID}),
      'lifecycleRevision', (SELECT revision FROM ${organizationLifecycleState} WHERE id = 1),
      'pendingOperations', (SELECT count(*) FROM ${organizationChangeOperations} WHERE status = 'PENDING'),
      'employeeOrganizationId', (SELECT organization_id FROM company_workforce_resource_bindings WHERE resource_type = 'employee' AND resource_id = employee.id),
      'publicResponsibilities', json((SELECT json_group_array(json(resource_json)) FROM (
        SELECT json_object(
          'resourceId', resource.resource_id, 'revision', resource.revision,
          'organizationRevision', resource.organization_revision,
          'state', resource.state, 'effectiveFrom', resource.effective_from,
          'effectiveTo', resource.effective_to, 'attributesJson', resource.attributes_json,
          'commandId', resource.command_id, 'actorAccountId', resource.actor_account_id,
          'reason', resource.reason, 'recordedAt', resource.recorded_at,
          'bindingEmployeeId', binding.employee_id
        ) AS resource_json
        FROM company_resource_heads head
        JOIN company_resource_revisions resource ON resource.organization_id = head.organization_id
          AND resource.resource_type = head.resource_type AND resource.resource_id = head.resource_id
        LEFT JOIN company_responsibility_resource_bindings binding ON binding.resource_id = head.resource_id
        WHERE head.organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND head.resource_type = 'responsibility-assignment'
          AND json_extract(head.attributes_json, '$.holderType') = 'employee'
          AND json_extract(head.attributes_json, '$.holderId') = employee.id
        ORDER BY resource.resource_id, resource.revision
      ))),
      'periods', json((SELECT json_group_array(json(period_json)) FROM (
        SELECT json_set(json_object('periodId', period.period_id, 'revision', period.revision,
          'employeeId', period.employee_id, 'employmentId', period.employment_id,
          'organizationUnitId', period.organization_unit_id, 'responsibilityType', period.responsibility_type,
          'startsOn', period.starts_on, 'endsOn', period.ends_on, 'isVoid', period.is_void,
          'recordedByActionId', period.recorded_by_action_id, 'recordedAt', period.recorded_at),
          '$.actorAccountId', operation.actor_account_id, '$.reason', operation.reason,
          '$.evidenceReferencesJson', operation.evidence_references_json,
          '$.requestFingerprint', operation.request_fingerprint, '$.operationStatus', operation.status,
          '$.resourceId', binding.resource_id, '$.periodRevision', binding.period_revision) AS period_json
        FROM ${organizationResponsibilityPeriodVersions} period
        LEFT JOIN ${organizationChangeOperations} operation ON operation.id = period.recorded_by_action_id
        LEFT JOIN company_responsibility_period_bindings binding ON binding.period_id = period.period_id
        WHERE period.employee_id = employee.id ORDER BY period.period_id, period.revision
      )))
    ) AS snapshot_json FROM company_employees employee WHERE employee.id = ${employeeId}`
  }
}
