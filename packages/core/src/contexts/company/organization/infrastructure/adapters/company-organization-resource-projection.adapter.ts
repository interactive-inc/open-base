import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationUnitPeriodValue } from "@open-base/core/company/organization/domain/values/organization-unit-period.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyResponsibilityResourceProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-responsibility-resource-projection.adapter"
import { CompanyAssignmentResourceProjectionAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-assignment-resource-projection.adapter"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { OrganizationWorkforceChangeEntity } from "@open-base/core/company/organization/domain/entities/organization-workforce-change.entity"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { OrganizationUnitChangeStatementAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization-unit-change-statement.adapter"
import { OrganizationStructureValue } from "@open-base/core/company/organization/domain/values/organization-structure.value"
import { sql } from "drizzle-orm"
import { organizationUnits } from "@open-base/core/database/schema/company/organization/organization"
import { companyOrganizationResourceBindings } from "@open-base/core/database/schema/company/organization/resources"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type PreparedCompanyOrganizationProjection = Readonly<{
  beforeWorkforce: ReadonlyArray<D1PreparedStatement>
  statements: ReadonlyArray<D1PreparedStatement>
}>

/** 既定Companyの公開組織変更を、既存の期間台帳と同じtransactionへ接続する。 */
export class CompanyOrganizationResourceProjectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async prepare(
    change: CompanyChangeValue,
    fingerprint: string,
  ): Promise<PreparedCompanyOrganizationProjection | Error> {
    const resources = change.resources.filter(
      (resource) =>
        resource.type === "organization-unit" &&
        new CompanyOrganizationIdValue({ id: resource.organizationId }).isDefault,
    )

    if (
      resources.length === 0 &&
      !change.resources.some(
        (resource) =>
          resource.type === "assignment" || resource.type === "responsibility-assignment",
      )
    ) {
      return { beforeWorkforce: [], statements: [] }
    }

    const first =
      resources[0] ??
      change.resources.find(
        (resource) =>
          resource.type === "assignment" || resource.type === "responsibility-assignment",
      )

    if (first === undefined) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const operationKey = `org-resource:${fingerprint}`

    const operationId = WorkforceIdValue.restoreOpaque(
      "personnel_action",
      CompanyIdValue.ofOrganizationOperation(operationKey),
    )

    const assignmentProjection = await new CompanyAssignmentResourceProjectionAdapter(
      this.c,
    ).prepare(change, operationId)

    if (assignmentProjection instanceof Error) {
      return assignmentProjection
    }

    const responsibilityProjection = await new CompanyResponsibilityResourceProjectionAdapter(
      this.c,
    ).prepare(change, operationId)

    if (responsibilityProjection instanceof Error) {
      return responsibilityProjection
    }

    if (
      resources.length === 0 &&
      assignmentProjection.assignments.length === 0 &&
      responsibilityProjection.responsibilities.length === 0
    ) {
      return {
        beforeWorkforce: [],
        statements: [...assignmentProjection.bindings, ...responsibilityProjection.bindings],
      }
    }

    const snapshot = await new ReadOrganizationUnits(this.c).readSnapshot(first.effectiveFrom)

    if (!snapshot.ok) {
      return new Error("organization projection snapshot unavailable", { cause: snapshot.cause })
    }

    const periods: OrganizationUnitPeriodValue[] = []

    for (const resource of resources) {
      const period = OrganizationUnitPeriodValue.fromResource(resource)

      if (period === null) {
        return new CompanyResourceValidationError("invalid_organization")
      }

      periods.push({ ...period, recordedByActionId: operationId, recordedAt: change.recordedAt })
    }

    const ids = [...new Set(periods.map((period) => period.organizationUnitId))]

    const existing = await toD1Statement(
      this.c.env.DB,
      sql`SELECT unit.id, binding.organization_id FROM ${organizationUnits} AS unit
      LEFT JOIN ${companyOrganizationResourceBindings} AS binding ON binding.organization_unit_id = unit.id
      WHERE unit.id IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`,
    ).all<{ id: string; organization_id: string | null }>()

    if (!existing.success) {
      return new Error("organization bindings unavailable")
    }

    if (
      existing.results.some((unit) => unit.organization_id !== CompanyOrganizationIdValue.DEFAULT)
    ) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const newIds = ids.filter((id) => !existing.results.some((unit) => unit.id === id))

    for (const period of periods) {
      const previous = snapshot.snapshot.units.find((unit) => unit.periodId === period.periodId)

      if (
        period.revision !== (previous?.revision ?? 0) + 1 ||
        (previous !== undefined && previous.organizationUnitId !== period.organizationUnitId)
      ) {
        return new CompanyResourceValidationError("invalid_organization")
      }
    }

    const units = snapshot.snapshot.units.filter(
      (unit) => !periods.some((period) => period.periodId === unit.periodId),
    )

    const structure = OrganizationStructureValue.restore({
      revision:
        snapshot.snapshot.revision +
        periods.length +
        assignmentProjection.assignments.length +
        responsibilityProjection.responsibilities.length,
      asOf: first.effectiveFrom,
      units: [...units, ...periods],
    })

    if (!(structure instanceof OrganizationStructureValue)) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const typed = OrganizationWorkforceChangeEntity.restore({
      operationId,
      operationKey,
      expectedRevision: snapshot.snapshot.revision,
      asOf: first.effectiveFrom,
      recordedAt: change.recordedAt,
      actorAccountId: change.actorAccountId,
      reason: "organization_resource_change",
      evidenceReferences: [
        {
          context: "company",
          kind: "command",
          id: change.commandId,
          version: String(change.expectedRevision + 1),
        },
      ],
      organizationUnits: newIds.map((id) => ({ id, createdAt: change.recordedAt })),
      unitPeriods: periods.toSorted(
        (left, right) =>
          Number(!left.isVoid && left.endsOn === null) -
            Number(!right.isVoid && right.endsOn === null) ||
          left.startsOn.localeCompare(right.startsOn),
      ),
      assignments: assignmentProjection.assignments,
      responsibilities: responsibilityProjection.responsibilities,
    })

    if (typed instanceof Error) {
      return new CompanyResourceValidationError("invalid_organization")
    }

    const statements = new OrganizationUnitChangeStatementAdapter(this.c).prepare(
      typed,
      fingerprint,
    )

    const completed = statements.at(-1)

    if (completed === undefined) {
      return new Error("organization completion statement missing")
    }

    const withdrawalCount = [
      ...assignmentProjection.assignments,
      ...responsibilityProjection.responsibilities,
    ].filter((period) => period.isVoid).length

    return {
      beforeWorkforce: statements.slice(0, withdrawalCount + 1),
      statements: [
        ...statements.slice(withdrawalCount + 1, -1),
        ...newIds.map((id) =>
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO ${companyOrganizationResourceBindings}
      (organization_unit_id, organization_id, recorded_at) VALUES (${id}, ${CompanyOrganizationIdValue.DEFAULT}, ${change.recordedAt})`,
          ),
        ),
        ...assignmentProjection.bindings,
        ...responsibilityProjection.bindings,
        completed,
      ],
    }
  }
}
