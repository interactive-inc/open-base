import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import type { PersonnelActionId } from "@open-base/core/company/kernel/domain/values/personnel-action-id.value"
import type { WorkforcePeriodId } from "@open-base/core/company/kernel/domain/values/workforce-period-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyAssignmentResourceTimelineValue } from "@open-base/core/company/organization/domain/values/company-assignment-resource-timeline.value"
import { CompanyAssignmentResourceHistory } from "@open-base/core/company/organization/interface/queries/company-assignment-resource-history"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { z } from "zod"
import { sql } from "drizzle-orm"
import { organizationAssignmentPeriodVersions } from "@open-base/core/database/schema/company/organization/organization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"

const date = z.string().refine(CalendarDateValue.isValid)
const periodRow = z.object({
  period_id: z.string(),
  revision: z.number().int().positive(),
  expected_revision: z.number().int().positive(),
  employee_id: z.string(),
  employment_id: z.string(),
  organization_unit_id: z.string(),
  assignment_type: z.enum(["PRIMARY", "CONCURRENT"]),
  position_title: z.string().nullable(),
  manager_employee_id: z.string().nullable(),
  starts_on: date,
  ends_on: date.nullable(),
  is_void: z.number().int().min(0).max(1),
  recorded_by_action_id: z.string(),
  recorded_at: z.number().int().nonnegative(),
})

type PreparedCompanyAssignments = Readonly<{
  assignments: ReadonlyArray<OrgAssignmentPeriod>
  bindings: ReadonlyArray<D1PreparedStatement>
}>

/** 公開所属の全期間を既存の組織operationへ渡し、期間ごとの正本と版を固定する。 */
export class CompanyAssignmentResourceProjectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    change: CompanyChangeValue,
    operationId: PersonnelActionId,
  ): Promise<PreparedCompanyAssignments | Error> {
    const assignments: OrgAssignmentPeriod[] = []
    const bindings: D1PreparedStatement[] = []

    for (const resource of change.resources.filter((resource) => resource.type === "assignment")) {
      if (!new CompanyOrganizationIdValue({ id: resource.organizationId }).isDefault) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      const history = await new CompanyAssignmentResourceHistory(this.c).readRevisions(resource)

      if (history instanceof Error) {
        return history
      }

      // 今回の版が訂正する版は、保存済みの履歴と同じく訂正元として渡す。渡さないと、発効日を直した訂正の
      // 訂正元が有効な履歴に残り、正本の時点参照と違う期間を投影する。
      const correctsRevision =
        change.corrections.find(
          (correction) =>
            correction.type === resource.type &&
            correction.id === resource.id &&
            correction.revision === resource.revision,
        )?.correctsRevision ?? null

      const timeline = CompanyAssignmentResourceTimelineValue.create([
        ...history,
        {
          organizationId: resource.organizationId,
          type: resource.type,
          id: resource.id,
          revision: resource.revision,
          state: resource.state,
          effectiveFrom: resource.effectiveFrom,
          effectiveTo: resource.effectiveTo,
          attributes: resource.attributes,
          correctsRevision,
        },
      ])

      if (timeline instanceof Error) {
        return timeline
      }

      const rows = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT organization_id, employee_id, resource_revision FROM company_assignment_resource_bindings WHERE resource_id = ${resource.id}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT period.*, binding.period_revision AS expected_revision
          FROM company_assignment_period_bindings binding
          JOIN ${organizationAssignmentPeriodVersions} period ON period.period_id = binding.period_id
          WHERE binding.resource_id = ${resource.id} AND period.revision = (SELECT max(latest.revision) FROM ${organizationAssignmentPeriodVersions} latest WHERE latest.period_id = period.period_id)
          ORDER BY period.period_id`,
        ),
      ])

      if (rows.length !== 2 || rows.some((row) => !row.success)) {
        return new Error("failed to read assignment projection snapshot")
      }

      const binding = z
        .object({
          organization_id: z.string(),
          employee_id: z.string(),
          resource_revision: z.number().int().positive(),
        })
        .nullable()
        .safeParse(rows[0]?.results[0] ?? null)

      const periods = z.array(periodRow).safeParse(rows[1]?.results)

      if (!binding.success || !periods.success) {
        return new CompanyResourceValidationError("invalid_resource")
      }

      if (
        binding.data !== null &&
        (binding.data.organization_id !== resource.organizationId ||
          binding.data.employee_id !== timeline.employeeId ||
          binding.data.resource_revision !== resource.revision - 1)
      ) {
        return new CompanyResourceValidationError("invalid_revision")
      }

      if (
        periods.data.some(
          (period) =>
            period.revision !== period.expected_revision ||
            period.employee_id !== timeline.employeeId ||
            period.manager_employee_id !== null,
        )
      ) {
        return new CompanyResourceValidationError("invalid_revision")
      }

      const current = new Map(
        periods.data.map((period) => [period.period_id, this.toPeriod(period)]),
      )

      const target = new Map<
        WorkforcePeriodId,
        { period: OrgAssignmentPeriod; sourceRevision: number }
      >()

      for (const segment of timeline.segments) {
        const matching = [...current.values()]
          .filter(
            (period) =>
              period.startsOn === segment.startsOn &&
              period.employeeId === segment.employeeId &&
              period.employmentId === segment.employmentId &&
              period.organizationUnitId === segment.organizationUnitId &&
              period.assignmentType === segment.assignmentType,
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
            assignmentType: segment.assignmentType,
            positionTitle: segment.positionTitle,
            managerEmployeeId: null,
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
        { period: OrgAssignmentPeriod; sourceRevision: number }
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

          assignments.push(voided)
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

        assignments.push(period)
        final.set(period.periodId, { period, sourceRevision: next.sourceRevision })
      }

      bindings.push(
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO company_assignment_resource_bindings
        (resource_id, organization_id, employee_id, resource_revision, recorded_at) VALUES (${resource.id}, ${resource.organizationId}, ${timeline.employeeId}, ${resource.revision}, ${change.recordedAt})
        ON CONFLICT (resource_id) DO UPDATE SET resource_revision = excluded.resource_revision, recorded_at = excluded.recorded_at`,
        ),
      )

      for (const entry of final.values()) {
        bindings.push(
          toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO company_assignment_period_bindings (period_id, resource_id, period_revision, source_revision)
          VALUES (${entry.period.periodId}, ${resource.id}, ${entry.period.revision}, ${entry.sourceRevision}) ON CONFLICT (period_id) DO UPDATE SET period_revision = excluded.period_revision, source_revision = excluded.source_revision`,
          ),
        )
      }
    }

    return { assignments, bindings }
  }

  private samePeriod(left: OrgAssignmentPeriod, right: OrgAssignmentPeriod): boolean {
    return (
      left.isVoid === right.isVoid &&
      left.startsOn === right.startsOn &&
      left.endsOn === right.endsOn &&
      left.positionTitle === right.positionTitle
    )
  }

  private async periodId(
    resourceId: string,
    segment: CompanyAssignmentResourceTimelineValue["segments"][number],
  ): Promise<WorkforcePeriodId> {
    const fingerprint = new TextEncoder().encode(
      JSON.stringify([
        resourceId,
        segment.startsOn,
        segment.employeeId,
        segment.employmentId,
        segment.organizationUnitId,
        segment.assignmentType,
      ]),
    )

    const digest = await crypto.subtle.digest("SHA-256", fingerprint)

    const hex = Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("")

    return WorkforceIdValue.restoreOpaque(
      "period",
      CompanyIdValue.derive("assignment-resource-period", hex),
    )
  }

  private toPeriod(row: z.infer<typeof periodRow>): OrgAssignmentPeriod {
    return {
      periodId: WorkforceIdValue.restoreOpaque("period", row.period_id),
      revision: row.revision,
      employeeId: WorkforceIdValue.restoreOpaque("employee", row.employee_id),
      employmentId: WorkforceIdValue.restoreOpaque("employment", row.employment_id),
      organizationUnitId: WorkforceIdValue.restoreOpaque(
        "organization_unit",
        row.organization_unit_id,
      ),
      assignmentType: row.assignment_type,
      positionTitle: row.position_title,
      managerEmployeeId: null,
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
