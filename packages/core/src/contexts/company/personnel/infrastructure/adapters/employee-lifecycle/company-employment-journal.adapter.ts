import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { workforceChanges } from "@open-base/core/database/statements/company/workforce/workforce-changes"
import { OpenPublishedInitialWorkforce } from "@open-base/core/company/workforce/interface/operations/open-published-initial-workforce"
import { OpenCompanyAccountResourceProjection } from "@open-base/core/company/profile/interface/operations/open-company-account-resource-projection"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { OpenCompanyEmploymentResourceHistory } from "@open-base/core/company/employment/interface/operations/open-company-employment-resource-history"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { PersonnelActionPersistenceProps } from "@open-base/core/company/personnel/infrastructure/adapters/employee-lifecycle/lib/personnel-action-persistence-props"
import { CompanyEmploymentJournalChangeValue } from "@open-base/core/company/employment/domain/values/company-employment-journal-change.value"
import {
  CompanyConflictError,
  CompanyOperationError,
  CompanyUnexpectedError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

const bindingRow = z.object({
  organization_id: z.string(),
  resource_revision: z.number().int().positive(),
  lifecycle_revision: z.number().int().nonnegative(),
})
type PreparedCompanyEmploymentJournal = Readonly<{
  statements: ReadonlyArray<D1PreparedStatement>
  bindings: ReadonlyArray<D1PreparedStatement>
  resources: ReadonlyArray<ResourceRevisionValue>
  organizationRevision: number | null
  /**
   * 新しい従業員の公開 resource と、人と従業員の投影。発令の行は従業員を参照するので、
   * 発令の行より前に置く。
   */
  identityStatements?: ReadonlyArray<D1PreparedStatement>
  /** 新しい従業員の雇用の投影。発令の行の後、子の期間の書込みより前に置く。 */
  openingEmploymentStatements?: ReadonlyArray<D1PreparedStatement>
  /** 公開履歴からの投影が期間と雇用の表を書く雇用。 */
  projectedEmploymentIds?: ReadonlyArray<string>
}>

/** 人事発令で更新する期間を公開履歴へ反映し、同じEmployeeの版を一緒に進める。 */
export class CompanyEmploymentJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async prepare(
    props: PersonnelActionPersistenceProps,
  ): Promise<PreparedCompanyEmploymentJournal | CompanyOperationError> {
    try {
      const snapshot = await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT organization_id, resource_revision, lifecycle_revision
          FROM company_workforce_resource_bindings WHERE resource_type = 'employee' AND resource_id = ${props.action.employeeId}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID}`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT resource_id, organization_id, resource_revision, lifecycle_revision
          FROM company_workforce_resource_bindings WHERE resource_type = 'employment' AND employee_id = ${props.action.employeeId}`,
        ),
      ])

      if (snapshot.length !== 3 || snapshot.some((result) => !result.success)) {
        return new CompanyUnexpectedError("公開雇用の版を参照できません")
      }

      const employee = bindingRow.nullable().safeParse(snapshot[0]?.results[0] ?? null)

      const revision = z
        .object({ revision: z.number().int().nonnegative() })
        .nullable()
        .safeParse(snapshot[1]?.results[0] ?? null)

      const employments = z
        .array(bindingRow.extend({ resource_id: z.string() }))
        .safeParse(snapshot[2]?.results)

      if (!employee.success || !revision.success || !employments.success) {
        return new CompanyUnexpectedError("公開雇用の所有関係が不正です")
      }

      if (employee.data === null) {
        if (employments.data.length > 0) {
          return new CompanyUnexpectedError("公開雇用のEmployee対応が欠けています")
        }

        if (props.prospectiveEmployee !== undefined) {
          if (props.projection.newEmploymentType === null) {
            return new CompanyUnexpectedError("新規雇用の区分がありません")
          }

          const period = props.projection.schedule.employments[0]

          if (period === undefined || props.projection.schedule.employments.length !== 1) {
            return new CompanyUnexpectedError("新規従業員の雇用期間が不正です")
          }

          // 新しい従業員は公開 resource を先に書き、従業員と雇用の表、期間はその投影として作る。
          const expectedRevision = revision.data?.revision

          if (expectedRevision === undefined) {
            return new CompanyUnexpectedError("公開Companyの会社版を参照できません")
          }

          const published = await new OpenPublishedInitialWorkforce(this.c).prepare({
            employeeId: props.action.employeeId,
            employmentId: period.employmentId,
            officialName: props.prospectiveEmployee.name,
            employeeCode: props.prospectiveEmployee.code,
            email: props.prospectiveEmployee.email ?? null,
            phone: null,
            employmentType: props.projection.newEmploymentType,
            status: "active",
            effectiveOn: CalendarDateValue.restore(period.startsOn),
            accountLink:
              props.prospectiveEmployee.accountId === undefined
                ? undefined
                : {
                    accountId: props.prospectiveEmployee.accountId,
                    effectiveOn: CalendarDateValue.restore(
                      props.businessDate < period.startsOn ? period.startsOn : props.businessDate,
                    ),
                  },
            commandId: `initial-workforce:${props.action.id}`,
            actorAccountId: props.command.session.accountId,
            reason: `personnel_action:${props.action.kind}:${props.action.id}`,
            recordedAt: props.action.recordedAt * 1000,
            expectedOrganizationRevision: expectedRevision,
            actionId: props.action.id,
            businessDate: props.businessDate,
            lifecycleRevision: props.revisions.employeeRevision + 1,
          })

          if (published instanceof Error) {
            return new CompanyUnexpectedError("公開Companyの初期記録を準備できません", {
              cause: published,
            })
          }

          const accounts = new OpenCompanyAccountResourceProjection(this.c).prepare(
            published.change,
          )

          if (accounts instanceof Error) {
            return new CompanyUnexpectedError("Accountとの対応を準備できません", {
              cause: accounts,
            })
          }

          return {
            identityStatements: [...published.identityStatements, ...accounts],
            openingEmploymentStatements: published.employmentStatements,
            projectedEmploymentIds: [period.employmentId],
            statements: published.commitStatements,
            bindings: [],
            resources: [],
            organizationRevision: published.organizationRevision,
          }
        }

        // 接続の完了を記録した会社では、未接続の従業員への発令は旧台帳だけを変える経路になる。
        // 公開履歴と食い違う記録を作らないよう拒否し、記録の前なら保存時にも同じ条件を再検査する。
        const completed = await toD1Statement(
          this.c.env.DB,
          sql`SELECT 1 FROM company_workforce_connection_completions WHERE organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID}`,
        ).first()

        if (completed !== null) {
          return new CompanyValidationError(
            "公開履歴へ接続していない従業員には発令できません",
            "unconnected_employee",
          )
        }

        return {
          statements: [
            toD1Statement(
              this.c.env.DB,
              sql`SELECT CASE WHEN EXISTS (
              SELECT 1 FROM company_workforce_connection_completions
              WHERE organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID}
            ) THEN json_extract('', '$') ELSE 1 END`,
            ),
          ],
          bindings: [],
          resources: [],
          organizationRevision: null,
        }
      }

      if (
        revision.data === null ||
        employee.data.organization_id !== COMPANY_DEFAULT_ORGANIZATION_ID ||
        employee.data.lifecycle_revision !== props.revisions.employeeRevision ||
        employments.data.some(
          (binding) =>
            binding.organization_id !== employee.data?.organization_id ||
            binding.lifecycle_revision !== props.revisions.employeeRevision,
        )
      ) {
        return new CompanyConflictError(
          "公開雇用と人事発令の版が一致しません",
          "personnel_action_stale",
        )
      }

      const organizationId = employee.data.organization_id
      const resources: ResourceRevisionValue[] = []
      const bindings: D1PreparedStatement[] = []

      const statements: D1PreparedStatement[] = [
        toD1Statement(
          this.c.env.DB,
          workforceChanges.checkWorkforceRevision({
            employeeId: props.action.employeeId,
            resourceRevision: employee.data.resource_revision,
            lifecycleRevision: props.revisions.employeeRevision,
          }),
        ),
        abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
      ]

      const affected = new Set(
        props.projection.mutations.flatMap((mutation) =>
          mutation.periodType === "employment"
            ? [mutation.after.employmentId]
            : mutation.periodType === "status"
              ? [mutation.after.employmentPeriodId]
              : [],
        ),
      )

      for (const employmentId of affected) {
        const period = [
          ...props.projection.schedule.employments,
          ...props.projection.mutations.flatMap((mutation) =>
            mutation.periodType === "employment" ? [mutation.after] : [],
          ),
        ]
          .filter((candidate) => candidate.employmentId === employmentId)
          .toSorted((left, right) => right.revision - left.revision)[0]

        if (period === undefined) {
          return new CompanyUnexpectedError("変更後の雇用期間がありません")
        }

        const history = await new OpenCompanyEmploymentResourceHistory(this.c).read({
          organizationId,
          id: employmentId,
        })

        if (history instanceof Error) {
          return new CompanyUnexpectedError("公開雇用の履歴を参照できません", { cause: history })
        }

        const binding = employments.data.find((candidate) => candidate.resource_id === employmentId)

        if (
          (binding === undefined && history.length !== 0) ||
          (binding !== undefined && binding.resource_revision !== history.at(-1)?.revision)
        ) {
          return new CompanyConflictError(
            "公開雇用の版が更新されています",
            "personnel_action_stale",
          )
        }

        if (
          binding === undefined &&
          props.scheduleBefore.employments.some(
            (previous) => previous.employmentId === employmentId,
          )
        ) {
          return new CompanyValidationError(
            "既存雇用と公開履歴の対応がありません",
            "lifecycle_projection_mismatch",
          )
        }

        const changes = CompanyEmploymentJournalChangeValue.create({
          organizationId,
          history,
          employment: period,
          statuses: props.projection.schedule.statuses,
          // 既存契約の属性は履歴から保全し、新規契約だけ確認済みの区分を使う。
          initialAttributes: {
            employeeId: props.action.employeeId,
            ...(props.projection.newEmploymentType === null
              ? {}
              : { employmentType: props.projection.newEmploymentType }),
            status: "ACTIVE",
          },
        })

        if (changes instanceof Error) {
          return new CompanyValidationError(
            "人事発令を公開雇用の履歴へ変換できません",
            "lifecycle_projection_mismatch",
            { cause: changes },
          )
        }

        resources.push(...changes.resources)

        const resourceRevision = changes.resources.at(-1)?.revision ?? binding?.resource_revision

        if (resourceRevision === undefined) {
          return new CompanyUnexpectedError("公開雇用の結果revisionがありません")
        }

        bindings.push(
          toD1Statement(
            this.c.env.DB,
            workforceChanges.bindEmployment({
              resourceId: employmentId,
              organizationId,
              employeeId: props.action.employeeId,
              resourceRevision,
              lifecycleRevision: props.revisions.employeeRevision + 1,
              lastActionId: props.action.id,
            }),
          ),
        )

        bindings.push(abortWhenPreviousStatementChangedNoRows(this.c.env.DB))
      }

      bindings.push(
        toD1Statement(
          this.c.env.DB,
          workforceChanges.advanceWorkforceRevision({
            lifecycleRevision: props.revisions.employeeRevision + 1,
            employeeId: props.action.employeeId,
            organizationId,
          }),
        ),
      )

      return { statements, bindings, resources, organizationRevision: revision.data.revision }
    } catch (cause) {
      return new CompanyUnexpectedError("公開雇用の履歴を準備できません", { cause })
    }
  }
}
