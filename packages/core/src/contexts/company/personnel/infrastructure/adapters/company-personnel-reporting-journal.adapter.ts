import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { assignmentChanges } from "@open-base/core/database/statements/company/organization"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import { CompanyResourceEffectivePeriodsValue } from "@open-base/core/company/revision/domain/values/company-resource-effective-periods.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { OrganizationRelation } from "@open-base/core/company/organization/domain/values/organization-relation.value"
import { CompanyPersonnelReportingChangeValue } from "@open-base/core/company/organization/domain/values/company-personnel-reporting-change.value"
import { CompanyReportingEmploymentChangeValue } from "@open-base/core/company/organization/domain/values/company-reporting-employment-change.value"
import { CompanyReportingRelationTimelineValue } from "@open-base/core/company/organization/domain/values/company-reporting-relation-timeline.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { HalfOpenPeriod } from "@open-base/core/lib/half-open-period"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import type { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"

const bindingSchema = z.object({
  resource_id: z.string(),
  employee_id: z.string(),
  employment_id: z.string(),
  organization_unit_id: z.string(),
  assignment_type: z.enum(["PRIMARY", "CONCURRENT"]),
})
type Binding = z.infer<typeof bindingSchema>

type Prepared = Readonly<{
  resources: ReadonlyArray<ResourceRevisionValue>
  bindings: ReadonlyArray<D1PreparedStatement>
  summary: PersonnelActionSummaryValue["detail"]
}>

/** 人事発令の直属上長を独立した公開履歴へ記録し、別途登録した上長関係を保全する。 */
export class CompanyPersonnelReportingJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    props: ConfirmedPersonnelAction,
    periodIds: ReadonlySet<string>,
    organizationRevision: number,
  ): Promise<Prepared | CompanyOperationError> {
    try {
      const history = await new ReadCompanyResources(this.c).findReportingRelationHistory(
        CompanyOrganizationIdValue.DEFAULT,
        organizationRevision,
      )

      if (history instanceof Error) {
        throw history
      }

      const corrections = await new ReadCompanyResources(this.c).findCorrections(
        CompanyOrganizationIdValue.DEFAULT,
        organizationRevision,
      )

      if (corrections instanceof Error) {
        throw corrections
      }

      const selected = await toD1Statement(
        this.c.env.DB,
        sql`SELECT * FROM company_personnel_reporting_bindings WHERE employee_id = ${props.action.employeeId}`,
      ).all()

      if (!selected.success) {
        throw new Error("Reporting bindings are unavailable")
      }

      const existing = z.array(bindingSchema).parse(selected.results)
      const scopes = [...existing]

      const input =
        props.command.input.kind === "corrected"
          ? props.command.input.replacementAction
          : props.command.input

      const replacements = props.projection.mutations.flatMap((mutation) =>
        mutation.periodType === "assignment" &&
        mutation.after.employeeId === props.action.employeeId &&
        mutation.before === null &&
        !mutation.after.isVoid &&
        periodIds.has(mutation.after.periodId) &&
        ("managerEmployeeCode" in input || mutation.after.managerEmployeeId !== null)
          ? [mutation.after]
          : [],
      )

      for (const period of replacements) {
        if (scopes.some((scope) => this.matches(scope, period))) {
          continue
        }

        if (period.managerEmployeeId === null) {
          continue
        }

        scopes.push({
          resource_id: this.c.var.uuid(),
          employee_id: period.employeeId,
          employment_id: period.employmentPeriodId,
          organization_unit_id: period.organizationUnitId,
          assignment_type: period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT",
        })
      }

      const correction = await this.correctionRevisions(props.action.correctsActionId)

      if (correction instanceof Error) {
        throw correction
      }

      const resources: ResourceRevisionValue[] = []
      const bindings: D1PreparedStatement[] = []
      let summary = props.action.summary

      for (const scope of scopes) {
        const versions = history.filter((resource) => resource.id === scope.resource_id)

        if (existing.includes(scope) && versions.length === 0) {
          throw new Error("Reporting binding has no public history")
        }

        const original = correction.filter((row) => row.resource_id === scope.resource_id)

        if (
          original.length > 0 &&
          versions.some(
            (resource) => resource.revision > Math.max(...original.map((row) => row.revision)),
          )
        ) {
          return new CompanyConflictError(
            "訂正対象の上長関係は後続の変更を受けています",
            "personnel_action_stale",
          )
        }

        const basis =
          original.length === 0
            ? versions
            : versions.filter(
                (resource) => resource.revision < Math.min(...original.map((row) => row.revision)),
              )

        const candidates = replacements.filter((period) => this.matches(scope, period))

        if (candidates.length > 1) {
          return new CompanyUnavailableError(
            "同じ範囲の上長指定が重複しています",
            "lifecycle_projection_mismatch",
          )
        }

        const replacement = candidates[0]

        if (summary.kind === "manager_changed" && replacement !== undefined) {
          const previous = CompanyResourceEffectivePeriodsValue.create({
            versions,
            corrections,
          }).versionOn(replacement.startsOn)

          const managerId =
            previous?.state === "active" &&
            previous.contains(CalendarDateValue.restore(replacement.startsOn))
              ? previous.readText("managerEmployeeId")
              : null

          summary = {
            ...summary,
            previousManagerEmployeeCode:
              [...props.employeeCodes].find((entry) => entry[0] === managerId)?.[1] ?? null,
          }
        }

        const change = CompanyPersonnelReportingChangeValue.create({
          resourceId: scope.resource_id,
          employeeId: scope.employee_id,
          organizationUnitId: scope.organization_unit_id,
          history: versions,
          basis,
          corrections,
          coverage: props.projection.schedule.assignments
            .filter(
              (period) =>
                !period.isVoid && periodIds.has(period.periodId) && this.matches(scope, period),
            )
            .map((period) => this.period(period)),
          ...(replacement === undefined
            ? {}
            : {
                replacement: {
                  ...this.replacementPeriod(
                    replacement,
                    CompanyResourceEffectivePeriodsValue.create({ versions: basis, corrections }),
                  ),
                  managerEmployeeId: replacement.managerEmployeeId,
                },
              }),
        })

        if (change instanceof Error) {
          return new CompanyUnavailableError(
            "上長関係の履歴を更新できません",
            "lifecycle_projection_mismatch",
            { cause: change },
          )
        }

        resources.push(...change.resources)

        if (!existing.includes(scope) && change.resources.length > 0) {
          bindings.push(
            toD1Statement(
              this.c.env.DB,
              assignmentChanges.bindReportingRelation({
                resourceId: scope.resource_id,
                employeeId: scope.employee_id,
                employmentId: scope.employment_id,
                organizationUnitId: scope.organization_unit_id,
                assignmentType: scope.assignment_type,
                recordedByActionId: props.action.id,
              }),
            ),
          )
        }
      }

      if (props.projection.mutations.some((mutation) => mutation.periodType === "employment")) {
        const dependentIds = new Set(
          history
            .filter(
              (resource) =>
                resource.readText("employeeId") === props.action.employeeId ||
                resource.readText("managerEmployeeId") === props.action.employeeId,
            )
            .map((resource) => resource.id),
        )

        for (const resourceId of dependentIds) {
          if (scopes.some((scope) => scope.resource_id === resourceId)) {
            continue
          }

          const versions = history.filter((resource) => resource.id === resourceId)
          const original = correction.filter((row) => row.resource_id === resourceId)

          if (
            original.length > 0 &&
            versions.some(
              (resource) => resource.revision > Math.max(...original.map((row) => row.revision)),
            )
          ) {
            return new CompanyConflictError(
              "訂正対象の上長関係は後続の変更を受けています",
              "personnel_action_stale",
            )
          }

          const basis =
            original.length === 0
              ? versions
              : versions.filter(
                  (resource) =>
                    resource.revision < Math.min(...original.map((row) => row.revision)),
                )

          const change = CompanyReportingEmploymentChangeValue.create({
            employeeId: props.action.employeeId,
            history: versions,
            basis,
            corrections,
            employments: props.projection.schedule.employments
              .filter((period) => !period.isVoid)
              .map((period) => this.period(period)),
          })

          if (change instanceof Error) {
            return new CompanyUnavailableError(
              "雇用変更後の上長関係を準備できません",
              "lifecycle_projection_mismatch",
              { cause: change },
            )
          }

          resources.push(...change.resources)
        }
      }

      const validation = await this.validate(props, history, resources, corrections)

      return validation ?? { resources, bindings, summary }
    } catch (cause) {
      return new CompanyUnexpectedError("人事発令の上長履歴を準備できません", { cause })
    }
  }

  private matches(scope: Binding, period: LifecycleSchedule["assignments"][number]): boolean {
    return (
      scope.employee_id === period.employeeId &&
      scope.employment_id === period.employmentPeriodId &&
      scope.organization_unit_id === period.organizationUnitId &&
      scope.assignment_type === (period.assignmentType === "primary" ? "PRIMARY" : "CONCURRENT")
    )
  }

  private period(period: Readonly<{ startsOn: string; endsOn: string | null }>) {
    return {
      startsOn: CalendarDateValue.restore(period.startsOn),
      endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
    }
  }

  private replacementPeriod(
    period: LifecycleSchedule["assignments"][number],
    basis: CompanyResourceEffectivePeriodsValue<ResourceRevisionValue>,
  ) {
    const boundaries = [
      period.endsOn,
      basis.versionOn(period.startsOn)?.effectiveTo,
      ...basis.versions.map((resource) => resource.effectiveFrom),
    ]
      .filter((date) => date !== null && date !== undefined)
      .filter((date) => date > period.startsOn)
      .sort((left, right) => left.localeCompare(right))

    return this.period({ startsOn: period.startsOn, endsOn: boundaries[0] ?? null })
  }

  private async correctionRevisions(actionId: string | null) {
    if (actionId === null) {
      return []
    }

    const prefix = `lifecycle:${actionId}:`

    const result = await toD1Statement(
      this.c.env.DB,
      sql`SELECT resource_id, revision FROM company_resource_revisions
      WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = 'reporting-relation'
        AND substr(command_id, 1, length(${prefix})) = ${prefix}`,
    ).all()

    if (!result.success) {
      return new Error("Original reporting revisions are unavailable")
    }

    return z
      .array(z.object({ resource_id: z.string(), revision: z.number().int().positive() }))
      .parse(result.results)
  }

  private async validate(
    props: ConfirmedPersonnelAction,
    history: ReadonlyArray<ResourceRevisionValue>,
    resources: ReadonlyArray<ResourceRevisionValue>,
    corrections: ReadonlyArray<CompanyResourceCorrection>,
  ): Promise<CompanyOperationError | null> {
    const timeline = CompanyReportingRelationTimelineValue.create({
      history: [...history, ...resources],
      corrections,
    })

    if (timeline instanceof Error) {
      return new CompanyUnavailableError(
        "指揮命令の履歴が不正です",
        "lifecycle_projection_mismatch",
      )
    }

    const selected = await toD1Statement(
      this.c.env.DB,
      sql`SELECT period_id, employee_id, manager_employee_id,
      organization_unit_id, starts_on, ends_on FROM company_organization_assignment_period_versions period
      WHERE period.revision = (SELECT max(latest.revision) FROM company_organization_assignment_period_versions latest
        WHERE latest.period_id = period.period_id) AND period.is_void = 0 AND period.manager_employee_id IS NOT NULL`,
    ).all<{
      period_id: string
      employee_id: string
      manager_employee_id: string
      organization_unit_id: string
      starts_on: string
      ends_on: string | null
    }>()

    if (!selected.success) {
      throw new Error("Legacy reporting periods are unavailable")
    }

    const mutations = props.projection.mutations.filter(
      (mutation) => mutation.periodType === "assignment",
    )

    const affected = new Set(mutations.map((mutation) => mutation.after.periodId))

    const legacy: OrganizationRelation[] = selected.results
      .filter((row) => !affected.has(row.period_id))
      .map((row) => ({
        employeeId: row.employee_id,
        managerEmployeeId: row.manager_employee_id,
        organizationUnitId: row.organization_unit_id,
        startsOn: row.starts_on,
        endsOn: row.ends_on,
      }))

    if (timeline.hasManagementCycle(legacy)) {
      return new CompanyConflictError(
        "人事発令後の指揮命令が循環します",
        "personnel_action_invalid_transition",
      )
    }

    if (
      timeline
        .readPeriods()
        .some((relation) =>
          legacy.some(
            (other) =>
              relation.employeeId === other.employeeId &&
              relation.organizationUnitId === other.organizationUnitId &&
              (relation.endsOn === null || other.startsOn < relation.endsOn) &&
              (other.endsOn === null || relation.startsOn < other.endsOn),
          ),
        )
    ) {
      return new CompanyUnavailableError(
        "未接続の所属と公開の上長関係が重複しています",
        "lifecycle_projection_mismatch",
      )
    }

    const employment = await toD1Statement(
      this.c.env.DB,
      sql`SELECT employee_id, starts_on, ends_on FROM company_employment_period_versions period
      WHERE period.revision = (SELECT max(latest.revision) FROM company_employment_period_versions latest
        WHERE latest.period_id = period.period_id) AND period.is_void = 0`,
    ).all<{
      employee_id: string
      starts_on: string
      ends_on: string | null
    }>()

    if (!employment.success) {
      throw new Error("Reporting employment periods are unavailable")
    }

    const employments = [
      ...employment.results
        .filter((row) => row.employee_id !== props.action.employeeId)
        .map((row) => ({
          employeeId: row.employee_id,
          startsOn: row.starts_on,
          endsOn: row.ends_on,
        })),
      ...props.projection.schedule.employments.filter((period) => !period.isVoid),
    ]

    const changedIds = new Set(resources.map((resource) => resource.id))

    const managers = [
      ...new Set(
        resources
          .filter((resource) => resource.state === "active")
          .flatMap((resource) => {
            const id = resource.readText("managerEmployeeId")

            return id === null ? [] : [id]
          }),
      ),
    ]

    const connected = await toD1Statement(
      this.c.env.DB,
      sql`SELECT resource_id FROM company_workforce_resource_bindings
      WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = 'employee'
        AND resource_id IN (SELECT value FROM json_each(${JSON.stringify(managers)}))`,
    ).all<{ resource_id: string }>()

    if (!connected.success) {
      throw new Error("Manager resource bindings are unavailable")
    }

    if (managers.some((id) => !connected.results.some((row) => row.resource_id === id))) {
      return new CompanyUnavailableError(
        "上長の従業員履歴が未接続です",
        "lifecycle_projection_mismatch",
      )
    }

    const changed = CompanyReportingRelationTimelineValue.create({
      history: [...history.filter((resource) => changedIds.has(resource.id)), ...resources],
      corrections,
    })

    if (changed instanceof Error) {
      throw changed
    }

    for (const relation of changed.readPeriods()) {
      for (const employeeId of [relation.employeeId, relation.managerEmployeeId]) {
        if (
          !new HalfOpenPeriod(this.period(relation)).isCoveredBy(
            employments
              .filter((period) => period.employeeId === employeeId)
              .map((period) => this.period(period)),
          )
        ) {
          return new CompanyConflictError(
            "上長関係を雇用期間が覆っていません",
            "personnel_action_invalid_transition",
          )
        }
      }
    }

    return null
  }
}
