import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { CompanyResponsibilityJournal } from "@open-base/core/company/organization/interface/operations/company-responsibility-journal"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { CompanyEmploymentResourceProjection } from "@open-base/core/company/employment/interface/operations/company-employment-resource-projection"
import type { LifecycleSchedule } from "@open-base/core/company/kernel/domain/values/lifecycle-schedule.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyEmploymentDependentChangeValue } from "@open-base/core/company/employment/domain/values/company-employment-dependent-change.value"
import { CompanyTenureTimelineValue } from "@open-base/core/company/organization/domain/values/company-tenure-timeline.value"
import { CompanyEmploymentJournalAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/company-employment-journal.adapter"
import { CompanyAssignmentJournalAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/company-assignment-journal.adapter"
import { CompanyPersonnelReportingJournalAdapter } from "@open-base/core/company/personnel/infrastructure/adapters/company-personnel-reporting-journal.adapter"
import {
  CompanyConflictError,
  CompanyResourceValidationError,
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyUnavailableError,
} from "@open-base/core/company/kernel/domain/errors"
import type { OrgResponsibilityPeriod } from "@open-base/core/company/workforce/domain/values/org-responsibility-period.value"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"
import type { ConfirmedPersonnelAction } from "@open-base/core/company/personnel/domain/values/confirmed-personnel-action.value"
import type { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"

/** 同じ発令の雇用と所属を、参照先と版の順序を保って公開履歴へ確定する。 */
export class CompanyPersonnelResourceJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(props: ConfirmedPersonnelAction): Promise<
    | Readonly<{
        statements: ReadonlyArray<D1PreparedStatement>
        /** 雇用を開く投影。配属と責務は開いた雇用を参照するので、期間の書込みより前に置く。 */
        openingEmploymentStatements: ReadonlyArray<D1PreparedStatement>
        /** 新しい従業員の公開 resource と、人と従業員の投影。発令の行より前に置く。 */
        identityStatements: ReadonlyArray<D1PreparedStatement>
        summary: PersonnelActionSummaryValue["detail"]
      }>
    | CompanyOperationError
  > {
    try {
      const employment = await new CompanyEmploymentJournalAdapter(this.c).prepare(props)

      if (employment instanceof CompanyOperationError) {
        return employment
      }

      const assignment = await new CompanyAssignmentJournalAdapter(this.c).prepare(props)

      if (assignment instanceof CompanyOperationError) {
        return assignment
      }

      const reporting = await new CompanyPersonnelReportingJournalAdapter(this.c).prepare(
        props,
        assignment.periodIds,
        employment.organizationRevision,
      )

      if (reporting instanceof CompanyOperationError) {
        return reporting
      }

      const responsibilities = await new CompanyResponsibilityJournal(this.c).prepare({
        employeeId: props.action.employeeId,
        recordedAt: props.action.recordedAt * 1000,
        correctsActionId: props.action.correctsActionId,
        newOrganizationUnitIds: new Set(),
        changes: props.projection.mutations
          .filter((mutation) => mutation.periodType === "responsibility")
          .map((mutation) => ({
            before: mutation.before === null ? null : this.responsibilityPeriod(mutation.before),
            after: this.responsibilityPeriod(mutation.after),
          })),
      })

      if (responsibilities instanceof CompanyOperationError) {
        return responsibilities
      }

      if (responsibilities instanceof CompanyResourceValidationError) {
        return new CompanyUnavailableError(
          "公開責務の履歴を準備できません",
          "lifecycle_projection_mismatch",
          { cause: responsibilities },
        )
      }

      if (responsibilities instanceof Error) {
        return new CompanyUnexpectedError("公開責務の履歴を参照できません", {
          cause: responsibilities,
        })
      }

      const authority = await this.prepareAuthority(
        props,
        employment.organizationRevision,
        responsibilities.resourceIds,
      )

      if (authority instanceof CompanyOperationError) {
        return authority
      }

      const resources = [
        ...employment.resources,
        ...assignment.resources,
        ...reporting.resources,
        ...authority,
        ...responsibilities.resources,
      ]

      const statements = [...employment.statements]

      const openingEmploymentStatements: D1PreparedStatement[] = [
        ...employment.openingEmploymentStatements,
      ]

      if (resources.length > 0) {
        const change = CompanyChangeValue.createHistoryBatch({
          commandId: `lifecycle:${props.action.id}:0`,
          expectedRevision: employment.organizationRevision,
          actorAccountId: props.command.session.accountId,
          reason: `personnel_action:${props.action.kind}:${props.action.id}`,
          recordedAt: props.action.recordedAt * 1000,
          resources,
        })

        if (change instanceof Error) {
          return new CompanyUnexpectedError("人事発令の公開commandを作成できません", {
            cause: change,
          })
        }

        const journal = await new CompanyResourceJournal(this.c).prepare(change)

        if (journal instanceof Error) {
          return new CompanyUnexpectedError("人事発令の公開履歴を準備できません", {
            cause: journal,
          })
        }

        // 雇用と在籍状態の期間、雇用の表は、公開した雇用から投影する。発令の行と改訂番号は
        // 人事発令の保存が書くので、その発令を期間の記録元として渡す。
        const histories = new Map<string, ResourceRevisionValue[]>()

        for (const resource of change.resources) {
          if (resource.type !== "employment") {
            continue
          }

          const history = histories.get(resource.id) ?? []

          history.push(resource)
          histories.set(resource.id, history)
        }

        const closing: D1PreparedStatement[] = []

        for (const entry of histories) {
          const resource = entry[1].at(-1)

          if (resource === undefined) {
            continue
          }

          const projection = await new CompanyEmploymentResourceProjection(this.c).prepare({
            resource,
            stagedHistory: entry[1],
            change,
            fingerprint: journal.fingerprint,
            revisionOffset: 0,
            recordedBy: { actionId: props.action.id, businessDate: props.businessDate },
          })

          if (projection instanceof Error) {
            return new CompanyUnavailableError(
              "人事発令を雇用の期間へ投影できません",
              "lifecycle_projection_mismatch",
              { cause: projection },
            )
          }

          // 終了していない雇用は子の期間より先に開き、終了する雇用は子を閉じた後に閉じる。
          // 退職は終了日ではなく TERMINATED の状態の版で表されるので、状態でも閉じる変更と判定する。
          if (
            resource.state === "active" &&
            resource.effectiveTo === null &&
            resource.readText("status") !== "TERMINATED"
          ) {
            openingEmploymentStatements.push(...projection.statements)
          } else {
            closing.push(...projection.statements)
          }
        }

        // 雇用を閉じる投影は、子の期間を閉じた後、会社版を確定する前に置く。確定時の検査は
        // 配属が雇用期間に収まることを照合する。
        statements.push(...journal.statements, ...closing, journal.commit)
      }

      return {
        statements: [
          ...statements,
          ...responsibilities.bindings,
          ...employment.bindings,
          ...assignment.bindings,
          ...reporting.bindings,
        ],
        openingEmploymentStatements,
        identityStatements: employment.identityStatements,
        summary: reporting.summary,
      }
    } catch (cause) {
      return new CompanyUnexpectedError("人事発令の公開履歴を準備できません", { cause })
    }
  }

  private async prepareAuthority(
    props: ConfirmedPersonnelAction,
    organizationRevision: number,
    connectedResponsibilities: ReadonlySet<string>,
  ): Promise<ReadonlyArray<ResourceRevisionValue> | CompanyOperationError> {
    if (
      !props.projection.mutations.some(
        (mutation) => mutation.periodType === "employment" || mutation.periodType === "assignment",
      )
    ) {
      return []
    }

    const history = await new ReadCompanyResources(this.c).findEmploymentDependentHistory(
      CompanyOrganizationIdValue.DEFAULT,
      organizationRevision,
    )

    if (history instanceof Error) {
      return new CompanyUnexpectedError("等級割当・任用・決裁資格の履歴を参照できません", {
        cause: history,
      })
    }

    const corrections = await new ReadCompanyResources(this.c).findCorrections(
      CompanyOrganizationIdValue.DEFAULT,
      organizationRevision,
    )

    if (corrections instanceof Error) {
      return new CompanyUnexpectedError("等級割当・任用・決裁資格の訂正を参照できません", {
        cause: corrections,
      })
    }

    const resources: ResourceRevisionValue[] = []

    const identities = new Set(
      history
        .filter(
          (resource) =>
            resource.type !== "responsibility-assignment" ||
            !connectedResponsibilities.has(resource.id),
        )
        .filter(
          (resource) =>
            resource.readText("employeeId") === props.action.employeeId ||
            (resource.type === "responsibility-assignment" &&
              resource.readText("holderType") === "employee" &&
              resource.readText("holderId") === props.action.employeeId),
        )
        .map((resource) => `${resource.type}:${resource.id}`),
    )

    for (const identity of identities) {
      const versions = history.filter((resource) => `${resource.type}:${resource.id}` === identity)
      const first = versions[0]

      if (first === undefined) {
        return new CompanyUnexpectedError("雇用に付随する履歴がありません")
      }

      const prefix = `lifecycle:${props.action.correctsActionId}:`

      const original =
        props.action.correctsActionId === null
          ? null
          : await toD1Statement(
              this.c.env.DB,
              sql`
        SELECT min(revision) AS first_revision, max(revision) AS last_revision FROM company_resource_revisions
        WHERE organization_id = ${CompanyOrganizationIdValue.DEFAULT} AND resource_type = ${first.type} AND resource_id = ${first.id}
          AND substr(command_id, 1, length(${prefix})) = ${prefix}`,
            ).first<{ first_revision: number | null; last_revision: number | null }>()

      const firstRevision = original?.first_revision ?? null
      const lastRevision = original?.last_revision ?? null

      if (lastRevision !== null && versions.some((resource) => resource.revision > lastRevision)) {
        return new CompanyConflictError(
          "訂正対象の等級割当・任用・決裁資格は後続の変更を受けています",
          "personnel_action_stale",
        )
      }

      const basis =
        firstRevision === null
          ? versions
          : versions.filter((resource) => resource.revision < firstRevision)

      const change = CompanyEmploymentDependentChangeValue.create({
        employeeId: props.action.employeeId,
        history: versions,
        basis,
        corrections,
        schedule: props.projection.schedule,
      })

      if (change instanceof Error) {
        return new CompanyUnavailableError(
          "雇用変更後の等級割当・任用・決裁資格を準備できません",
          "lifecycle_projection_mismatch",
          { cause: change },
        )
      }

      resources.push(...change.resources)
    }

    // 退職日の訂正は、終えた任用を後任の任期の上まで延ばすことがある。
    if (
      CompanyTenureTimelineValue.create({
        history: [...history, ...resources],
        corrections,
      }).hasNewOverlap(CompanyTenureTimelineValue.create({ history, corrections }))
    ) {
      return new CompanyConflictError(
        "変更後の任用の任期が、ほかの任用と重なります",
        "personnel_action_invalid_transition",
      )
    }

    return resources
  }

  private responsibilityPeriod(
    period: LifecycleSchedule["responsibilities"][number],
  ): OrgResponsibilityPeriod {
    return {
      periodId: WorkforceIdValue.restoreOpaque("period", period.periodId),
      revision: period.revision,
      employeeId: period.employeeId,
      employmentId: period.employmentId,
      organizationUnitId: period.organizationUnitId,
      responsibilityType: WorkforceResponsibilityTypeValue.fromPersonnelAction(
        period.responsibilityType,
      ).type,
      startsOn: CalendarDateValue.restore(period.startsOn),
      endsOn: period.endsOn === null ? null : CalendarDateValue.restore(period.endsOn),
      isVoid: period.isVoid,
      recordedByActionId: WorkforceIdValue.restoreOpaque(
        "personnel_action",
        period.recordedByActionId,
      ),
      recordedAt: period.recordedAt * 1000,
    }
  }
}
