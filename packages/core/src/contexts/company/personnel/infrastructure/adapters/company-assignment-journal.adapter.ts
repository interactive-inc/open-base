import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization"
import { CompanyAssignmentResourceHistory } from "@open-base/core/company/organization/interface/queries/company-assignment-resource-history"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyAssignmentJournalChangeValue } from "@open-base/core/company/organization/domain/values/company-assignment-journal-change.value"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { z } from "zod"
import type { OrgAssignmentPeriod } from "@open-base/core/company/workforce/domain/values/org-assignment-period.value"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"

const rowSchema = z.object({
  resource_id: z.string(),
  resource_revision: z.number().int().positive(),
  source_employee_id: z.string(),
  period_revision: z.number().int().positive(),
  period_id: z.string(),
  revision: z.number().int().positive(),
  employee_id: z.string(),
  employment_id: z.string(),
  organization_unit_id: z.string(),
  assignment_type: z.enum(["PRIMARY", "CONCURRENT"]),
  position_title: z.string().nullable(),
  manager_employee_id: z.string().nullable(),
  starts_on: z.string().refine(CalendarDateValue.isValid),
  ends_on: z.string().refine(CalendarDateValue.isValid).nullable(),
  is_void: z.number().int().min(0).max(1),
  recorded_by_action_id: z.string(),
  recorded_at: z.number().int().nonnegative(),
})

type PreparedAssignments = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
  bindings: ReadonlyArray<D1PreparedStatement>
  periodIds: ReadonlySet<string>
}>

/** 公開Employeeの新しい所属と接続済み所属の変更を、同じ履歴と期間対応へ記録する。 */
export class CompanyAssignmentJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    props: ConfirmedPersonnelAction,
  ): Promise<PreparedAssignments | CompanyOperationError> {
    try {
      const mutations = props.projection.mutations
        .filter((mutation) => mutation.periodType === "assignment")
        .filter((mutation) => mutation.after.employeeId === props.action.employeeId)

      if (mutations.length === 0) {
        return { resources: [], bindings: [], periodIds: new Set() }
      }

      const selected = await toD1Statement(
        this.c.env.DB,
        sql`SELECT period.*, binding.resource_id, binding.period_revision,
        resource.resource_revision, resource.employee_id AS source_employee_id
        FROM company_assignment_period_bindings binding
        JOIN company_assignment_resource_bindings resource ON resource.resource_id = binding.resource_id
        JOIN company_organization_assignment_period_versions period ON period.period_id = binding.period_id
        WHERE resource.employee_id = ${props.action.employeeId} AND period.revision = (
          SELECT max(latest.revision) FROM company_organization_assignment_period_versions latest WHERE latest.period_id = period.period_id)
        ORDER BY period.period_id`,
      ).all()

      if (!selected.success) {
        return new CompanyUnexpectedError("公開所属の対応を参照できません")
      }

      const rows = z.array(rowSchema).safeParse(selected.results)

      if (!rows.success) {
        return new CompanyUnexpectedError("公開所属の対応が不正です", { cause: rows.error })
      }

      if (
        rows.data.some(
          (row) =>
            row.revision !== row.period_revision || row.employee_id !== row.source_employee_id,
        )
      ) {
        return new CompanyConflictError(
          "所属の対応する版が更新されています",
          "personnel_action_stale",
        )
      }

      const byPeriod = new Map(rows.data.map((row) => [row.period_id, row]))

      const affected = new Set(
        mutations.flatMap((mutation) => {
          const binding = byPeriod.get(mutation.after.periodId)

          return binding === undefined ? [] : [binding.resource_id]
        }),
      )

      if (affected.size === 0 && props.prospectiveEmployee === undefined) {
        const employee = await toD1Statement(
          this.c.env.DB,
          sql`SELECT organization_id FROM company_workforce_resource_bindings
          WHERE resource_type = 'employee' AND resource_id = ${props.action.employeeId}`,
        ).first<{ organization_id: string }>()

        if (employee === null) {
          return { resources: [], bindings: [], periodIds: new Set() }
        }

        if (employee.organization_id !== CompanyOrganizationIdValue.DEFAULT) {
          return new CompanyUnavailableError(
            "従業員の会社が所属台帳と一致しません",
            "lifecycle_projection_mismatch",
          )
        }
      }

      const periodsByResource = new Map<string, Map<string, OrgAssignmentPeriod>>()
      const periodIds = new Set(rows.data.map((row) => row.period_id))

      for (const resourceId of affected) {
        periodsByResource.set(
          resourceId,
          new Map(
            rows.data
              .filter((row) => row.resource_id === resourceId)
              .map((row) => [row.period_id, this.toPeriod(row)]),
          ),
        )
      }

      for (const mutation of mutations) {
        const binding = byPeriod.get(mutation.after.periodId)

        if (binding === undefined && mutation.before !== null) {
          continue
        }

        const period = mutation.after

        periodIds.add(period.periodId)

        const resourceId =
          binding?.resource_id ?? CompanyIdValue.derive("assignment", period.periodId)

        if (binding === undefined) {
          const unit = await toD1Statement(
            this.c.env.DB,
            sql`SELECT organization_id FROM company_organization_resource_bindings
            WHERE organization_unit_id = ${period.organizationUnitId}`,
          ).first<{ organization_id: string }>()

          if (unit?.organization_id !== CompanyOrganizationIdValue.DEFAULT) {
            return new CompanyUnavailableError(
              "異動先の組織履歴が未接続です",
              "lifecycle_projection_mismatch",
            )
          }
        }

        const group = periodsByResource.get(resourceId) ?? new Map<string, OrgAssignmentPeriod>()

        group.set(period.periodId, {
          periodId: WorkforceIdValue.restoreOpaque("period", period.periodId),
          revision: period.revision,
          employeeId: period.employeeId,
          employmentId: period.employmentPeriodId,
          organizationUnitId: period.organizationUnitId,
          assignmentType: period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
          positionTitle: period.positionTitle,
          managerEmployeeId: null,
          startsOn: CalendarDateValue.restore(period.startsOn),
          endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
          isVoid: period.isVoid,
          recordedByActionId: WorkforceIdValue.restoreOpaque(
            "personnel_action",
            period.recordedByActionId,
          ),
          recordedAt: period.recordedAt * 1000,
        })

        periodsByResource.set(resourceId, group)
      }

      const resources: ResourceRevisionValue[] = []
      const bindings: D1PreparedStatement[] = []

      for (const entry of periodsByResource) {
        const history = await new CompanyAssignmentResourceHistory(this.c).read({
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          id: entry[0],
        })

        if (history instanceof Error) {
          return new CompanyUnexpectedError("公開所属の履歴を参照できません", { cause: history })
        }

        const previous = rows.data.find((row) => row.resource_id === entry[0])

        if ((previous?.resource_revision ?? 0) !== history.length) {
          return new CompanyConflictError(
            "公開所属の版が更新されています",
            "personnel_action_stale",
          )
        }

        const change = CompanyAssignmentJournalChangeValue.create({
          resourceId: entry[0],
          history,
          periods: [...entry[1].values()],
        })

        if (change instanceof Error) {
          return new CompanyUnavailableError(
            "発令後の所属履歴を作成できません",
            "lifecycle_projection_mismatch",
            { cause: change },
          )
        }

        const revision = change.resources.at(-1)?.revision ?? history.length

        resources.push(...change.resources)

        bindings.push(
          toD1Statement(
            this.c.env.DB,
            assignmentChanges.bindAssignment({
              resourceId: entry[0],
              employeeId: props.action.employeeId,
              resourceRevision: revision,
              recordedAt: props.action.recordedAt * 1000,
            }),
          ),
        )

        for (const period of entry[1].values()) {
          const source = [...history, ...change.resources]
            .filter((resource) => resource.effectiveFrom <= period.startsOn)
            .toSorted(
              (left, right) =>
                right.effectiveFrom.localeCompare(left.effectiveFrom) ||
                right.revision - left.revision,
            )[0]

          if (source === undefined) {
            return new CompanyUnexpectedError("所属期間の公開履歴がありません")
          }

          bindings.push(
            toD1Statement(
              this.c.env.DB,
              assignmentChanges.bindAssignmentPeriod({
                periodId: period.periodId,
                resourceId: entry[0],
                periodRevision: period.revision,
                sourceRevision: source.revision,
              }),
            ),
          )
        }
      }

      return { resources, bindings, periodIds }
    } catch (cause) {
      return new CompanyUnexpectedError("公開所属の履歴を準備できません", { cause })
    }
  }

  private toPeriod(row: z.infer<typeof rowSchema>): OrgAssignmentPeriod {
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
      managerEmployeeId:
        row.manager_employee_id === null
          ? null
          : WorkforceIdValue.restoreOpaque("employee", row.manager_employee_id),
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
