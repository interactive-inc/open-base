import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import type { PersonnelActionId } from "@open-base/core/company/kernel/domain/values/personnel-action-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResponsibilityResourceTimelineValue } from "@open-base/core/company/organization/domain/values/company-responsibility-resource-timeline.value"
import { CompanyResponsibilityResourceHistoryAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-responsibility-resource-history.adapter"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { z } from "zod"
import { sql } from "drizzle-orm"
import { organizationResponsibilityPeriodVersions } from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"

const date = z.string().refine(CalendarDateValue.isValid)
const periodRow = z.object({
  period_id: z.string(),
  revision: z.number().int().positive(),
  expected_revision: z.number().int().positive(),
  employee_id: z.string(),
  employment_id: z.string(),
  organization_unit_id: z.string(),
  responsibility_type: z.string(),
  starts_on: date,
  ends_on: date.nullable(),
  is_void: z.number().int().min(0).max(1),
  recorded_by_action_id: z.string(),
  recorded_at: z.number().int().nonnegative(),
})

type PreparedCompanyResponsibilities = Readonly<{
  responsibilities: ReadonlyArray<OrgResponsibilityPeriod>
  bindings: ReadonlyArray<D1PreparedStatement>
}>

/** 公開責務の全期間を既存の組織operationへ渡し、期間ごとの対応と版を固定する。 */
export class CompanyResponsibilityResourceProjectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    change: CompanyChangeValue,
    operationId: PersonnelActionId,
  ): Promise<PreparedCompanyResponsibilities | Error> {
    const responsibilities: OrgResponsibilityPeriod[] = []
    const bindings: D1PreparedStatement[] = []

    for (const resource of change.resources.filter(
      (resource) => resource.type === "responsibility-assignment",
    )) {
      if (!new CompanyOrganizationIdValue({ id: resource.organizationId }).isDefault) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      const rows = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT organization_id, employee_id, employment_id, organization_unit_id, responsibility_type, responsibility_id, authority_scope_id, resource_revision FROM company_responsibility_resource_bindings WHERE resource_id = ${resource.id}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT period.*, binding.period_revision AS expected_revision
          FROM company_responsibility_period_bindings binding
          JOIN ${organizationResponsibilityPeriodVersions} period ON period.period_id = binding.period_id
          WHERE binding.resource_id = ${resource.id} AND period.revision = (SELECT max(latest.revision) FROM ${organizationResponsibilityPeriodVersions} latest WHERE latest.period_id = period.period_id)
          ORDER BY period.period_id`,
        ),
      ])

      if (rows.length !== 2 || rows.some((row) => !row.success)) {
        return new Error("failed to read responsibility projection snapshot")
      }

      const binding = z
        .object({
          organization_id: z.string(),
          employee_id: z.string(),
          employment_id: z.string(),
          organization_unit_id: z.string(),
          responsibility_type: z.string(),
          responsibility_id: z.string(),
          authority_scope_id: z.string(),
          resource_revision: z.number().int().positive(),
        })
        .nullable()
        .safeParse(rows[0]?.results[0] ?? null)

      const periods = z.array(periodRow).safeParse(rows[1]?.results)

      if (!binding.success || !periods.success) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      if (binding.data === null) {
        continue
      }

      const source = {
        employeeId: WorkforceIdValue.restoreOpaque("employee", binding.data.employee_id),
        employmentId: WorkforceIdValue.restoreOpaque("employment", binding.data.employment_id),
        organizationUnitId: WorkforceIdValue.restoreOpaque(
          "organization_unit",
          binding.data.organization_unit_id,
        ),
        responsibilityType: new WorkforceResponsibilityTypeValue({
          type: binding.data.responsibility_type,
        }).type,
        responsibilityId: binding.data.responsibility_id,
        authorityScopeId: binding.data.authority_scope_id,
      }

      const history = await new CompanyResponsibilityResourceHistoryAdapter(this.c).read(resource)

      if (history instanceof Error) {
        return history
      }

      const timeline = CompanyResponsibilityResourceTimelineValue.create({
        history: [...history.versions, resource],
        corrections: [...history.corrections, ...change.corrections],
        source,
      })

      if (timeline instanceof Error) {
        return timeline
      }

      if (
        binding.data !== null &&
        (binding.data.organization_id !== resource.organizationId ||
          binding.data.employee_id !== source.employeeId ||
          binding.data.resource_revision !== resource.revision - 1)
      ) {
        return new CompanyResourceValidationError("invalid_revision")
      }

      if (
        periods.data.some(
          (period) =>
            period.revision !== period.expected_revision ||
            period.employee_id !== source.employeeId ||
            period.employment_id !== source.employmentId ||
            period.organization_unit_id !== source.organizationUnitId ||
            period.responsibility_type !== source.responsibilityType,
        )
      ) {
        return new CompanyResourceValidationError("invalid_revision")
      }

      const current = new Map(
        periods.data.map((period) => [period.period_id, this.toPeriod(period)]),
      )

      const target = new Map<
        WorkforcePeriodId,
        { period: OrgResponsibilityPeriod; sourceRevision: number }
      >()

      for (const segment of timeline.segments) {
        const matching = [...current.values()]
          .filter(
            (period) =>
              period.startsOn === segment.startsOn &&
              period.employeeId === segment.employeeId &&
              period.employmentId === segment.employmentId &&
              period.organizationUnitId === segment.organizationUnitId &&
              period.responsibilityType === segment.responsibilityType,
          )
          .toSorted((left, right) => Number(left.isVoid) - Number(right.isVoid))

        const periodId = matching[0]?.periodId ?? (await this.periodId(resource.id, segment))
        const previous = current.get(periodId)

        target.set(periodId, {
          sourceRevision: segment.resourceRevision,
          period: {
            periodId,
            revision: previous?.revision ?? 0,
            employeeId: segment.employeeId,
            employmentId: segment.employmentId,
            organizationUnitId: segment.organizationUnitId,
            responsibilityType: segment.responsibilityType,
            startsOn: segment.startsOn,
            endsOn: segment.endsOn,
            isVoid: false,
            recordedByActionId: operationId,
            recordedAt: change.recordedAt,
          },
        })
      }

      const final = new Map<
        WorkforcePeriodId,
        { period: OrgResponsibilityPeriod; sourceRevision: number }
      >()

      for (const previous of current.values()) {
        const next = target.get(previous.periodId)

        if (!previous.isVoid && (next === undefined || !this.samePeriod(previous, next.period))) {
          const voided = {
            ...previous,
            revision: previous.revision + 1,
            isVoid: true,
            recordedByActionId: operationId,
            recordedAt: change.recordedAt,
          }

          responsibilities.push(voided)
          final.set(previous.periodId, { period: voided, sourceRevision: resource.revision })
        } else {
          final.set(previous.periodId, {
            period: previous,
            sourceRevision: next?.sourceRevision ?? resource.revision,
          })
        }
      }

      for (const next of target.values()) {
        const previous = final.get(next.period.periodId)?.period

        if (previous !== undefined && this.samePeriod(previous, next.period)) {
          continue
        }

        const period = { ...next.period, revision: (previous?.revision ?? 0) + 1 }

        responsibilities.push(period)
        final.set(period.periodId, { period, sourceRevision: next.sourceRevision })
      }

      bindings.push(
        toD1Statement(
          this.c.env.DB,
          sql`UPDATE company_responsibility_resource_bindings SET resource_revision = ${resource.revision}, recorded_at = ${change.recordedAt} WHERE resource_id = ${resource.id}`,
        ),
      )

      for (const entry of final.values()) {
        bindings.push(
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO company_responsibility_period_bindings (period_id, resource_id, period_revision, source_revision)
          VALUES (${entry.period.periodId}, ${resource.id}, ${entry.period.revision}, ${entry.sourceRevision}) ON CONFLICT (period_id) DO UPDATE SET period_revision = excluded.period_revision, source_revision = excluded.source_revision`,
          ),
        )
      }
    }

    return { responsibilities, bindings }
  }

  private samePeriod(left: OrgResponsibilityPeriod, right: OrgResponsibilityPeriod): boolean {
    return (
      left.isVoid === right.isVoid &&
      left.startsOn === right.startsOn &&
      left.endsOn === right.endsOn
    )
  }

  private async periodId(
    resourceId: string,
    segment: CompanyResponsibilityResourceTimelineValue["segments"][number],
  ): Promise<WorkforcePeriodId> {
    const fingerprint = new TextEncoder().encode(
      JSON.stringify([
        resourceId,
        segment.startsOn,
        segment.employeeId,
        segment.employmentId,
        segment.organizationUnitId,
        segment.responsibilityType,
      ]),
    )

    const digest = await crypto.subtle.digest("SHA-256", fingerprint)

    const hex = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")

    return WorkforceIdValue.restoreOpaque(
      "period",
      CompanyIdValue.derive("responsibility-resource-period", hex),
    )
  }

  private toPeriod(row: z.infer<typeof periodRow>): OrgResponsibilityPeriod {
    return {
      periodId: WorkforceIdValue.restoreOpaque("period", row.period_id),
      revision: row.revision,
      employeeId: WorkforceIdValue.restoreOpaque("employee", row.employee_id),
      employmentId: WorkforceIdValue.restoreOpaque("employment", row.employment_id),
      organizationUnitId: WorkforceIdValue.restoreOpaque(
        "organization_unit",
        row.organization_unit_id,
      ),
      responsibilityType: new WorkforceResponsibilityTypeValue({ type: row.responsibility_type })
        .type,
      startsOn: CalendarDateValue.restore(row.starts_on),
      endsOn: row.ends_on === null ? null : CalendarDateValue.restore(row.ends_on),
      isVoid: row.is_void === 1,
      recordedByActionId: WorkforceIdValue.restoreOpaque(
        "personnel_action",
        row.recorded_by_action_id,
      ),
      recordedAt: row.recorded_at,
    }
  }
}
