import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { CompanyAccountResourceProjection } from "@open-base/core/company/profile/interface/operations/company-account-resource-projection"
import { CompanyResponsibilityJournal } from "@open-base/core/company/organization/interface/operations/company-responsibility-journal"
import { PublishedInitialWorkforce } from "@open-base/core/company/workforce/interface/operations/published-initial-workforce"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { CompanyBootstrapEntity } from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { CompanyBootstrapRootSnapshotValue } from "@open-base/core/company/organization/domain/values/company-bootstrap-root-snapshot.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { sql } from "drizzle-orm"
import { companyOrganizationResourceBindings } from "@open-base/core/database/schema/company/organization/resources"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"
import { WorkforceResponsibilityTypeValue } from "@open-base/core/company/workforce/domain/values/workforce-responsibility-type.value"

/** 初期ルートの履歴を保全し、確認した会社名と会社文脈を同じ初期化へ保存する。 */
export class InitialCompanyResourceJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async prepare(
    command: CompanyBootstrapEntity,
    snapshot: CompanyBootstrapRootSnapshotValue,
    fingerprint: string,
    workforce: Readonly<{
      employeeId: string
      employmentId: string
      assignmentPeriodId: string
      /** 呼び出し側が書く、最初の状態の発令。 */
      actionId: string
    }>,
  ) {
    const source = snapshot.value
    const root = source.periods[0]

    if (
      source.organizationRevision !== 0 ||
      source.lifecycleRevision !== 1 ||
      source.bindingOrganizationId !== null ||
      source.pendingOperations !== 0 ||
      source.periods.length !== 1 ||
      root === undefined ||
      root.revision !== 1 ||
      root.kind !== "COMPANY" ||
      root.parentOrganizationUnitId !== null ||
      root.isVoid !== 0 ||
      root.endsOn !== null
    ) {
      return new CompanyConflictError(
        "既存の会社情報は初期化で上書きできません",
        "company_bootstrap_conflict",
      )
    }

    const originalRoot: CompanyResourceDraft = {
      organizationId: CompanyOrganizationIdValue.DEFAULT,
      type: "organization-unit",
      id: root.periodId,
      revision: root.revision,
      state: "active",
      effectiveFrom: CalendarDateValue.restore(root.startsOn),
      effectiveTo: root.endsOn,
      attributes: {
        organizationUnitId: root.organizationUnitId,
        code: root.code,
        officialName: root.officialName,
        kind: root.kind,
        parentOrganizationUnitId: root.parentOrganizationUnitId,
      },
    }

    const initial = CompanyChangeValue.create({
      commandId: `bootstrap-root:${command.commandId}`,
      expectedRevision: 0,
      actorAccountId: command.accountId,
      reason: command.reason,
      recordedAt: command.recordedAt,
      resources: [originalRoot],
    })

    if (initial instanceof Error) {
      return initial
    }

    if (command.effectiveOn < root.startsOn) {
      return new CompanyValidationError(
        "会社の組織履歴より前の在籍には履歴確認が必要です",
        "invalid_company_bootstrap_input",
      )
    }

    const currentPeriodId = CompanyIdValue.derive("bootstrap-root", fingerprint)
    const closeOriginal = root.startsOn < command.observedOn

    const closedRoot: CompanyResourceDraft = {
      ...originalRoot,
      revision: 2,
      state: closeOriginal ? "active" : "void",
      effectiveTo: closeOriginal ? CalendarDateValue.restore(command.observedOn) : null,
    }

    const currentRoot: CompanyResourceDraft = {
      ...originalRoot,
      id: currentPeriodId,
      revision: 1,
      effectiveFrom: CalendarDateValue.restore(command.observedOn),
      attributes: { ...originalRoot.attributes, officialName: command.organizationName },
    }

    const responsibilities = await new CompanyResponsibilityJournal(this.c).prepare({
      employeeId: WorkforceIdValue.restore("employee", workforce.employeeId),
      recordedAt: command.recordedAt,
      correctsActionId: null,
      newOrganizationUnitIds: new Set([root.organizationUnitId]),
      changes: command.initialResponsibilities.map((code) => ({
        before: null,
        after: {
          periodId: WorkforceIdValue.restore(
            "period",
            CompanyIdValue.derive(
              "bootstrap-responsibility",
              code.toLowerCase(),
              workforce.employeeId,
            ),
          ),
          revision: 1,
          employeeId: WorkforceIdValue.restore("employee", workforce.employeeId),
          employmentId: WorkforceIdValue.restore("employment", workforce.employmentId),
          organizationUnitId: WorkforceIdValue.restore(
            "organization_unit",
            root.organizationUnitId,
          ),
          responsibilityType: new WorkforceResponsibilityTypeValue({ type: code }).type,
          startsOn: CalendarDateValue.restore(command.observedOn),
          endsOn: null,
          isVoid: false,
          recordedByActionId: WorkforceIdValue.restore(
            "personnel_action",
            CompanyIdValue.derive("bootstrap-organization", workforce.employeeId),
          ),
          recordedAt: command.recordedAt,
        },
      })),
    })

    if (responsibilities instanceof Error) {
      return responsibilities
    }

    const final = CompanyChangeValue.create({
      commandId: `bootstrap-company:${command.commandId}`,
      expectedRevision: 2,
      actorAccountId: command.accountId,
      reason: command.reason,
      recordedAt: command.recordedAt,
      resources: [
        ...responsibilities.resources,
        closedRoot,
        currentRoot,
        {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "account-employee-link",
          id: CompanyIdValue.derive("account-link", workforce.employeeId),
          revision: 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(command.observedOn),
          effectiveTo: null,
          attributes: { accountId: command.accountId, employeeId: workforce.employeeId },
        },
        {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "assignment",
          id: CompanyIdValue.derive("assignment", workforce.assignmentPeriodId),
          revision: 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(command.effectiveOn),
          effectiveTo: null,
          attributes: {
            employeeId: workforce.employeeId,
            employmentId: workforce.employmentId,
            organizationUnitId: root.organizationUnitId,
            assignmentType: "PRIMARY",
            positionTitle: null,
          },
        },
        {
          organizationId: CompanyOrganizationIdValue.DEFAULT,
          type: "company-profile",
          id: "company-profile:default",
          revision: 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(command.observedOn),
          effectiveTo: null,
          attributes: {
            displayName: command.organizationName,
            representativeName: command.representativeName,
            locale: command.locale,
            timeZone: command.timeZone,
            fiscalYearStartMonth: command.fiscalYearStartMonth,
          },
        },
      ],
    })

    if (final instanceof Error) {
      return final
    }

    const journal = new CompanyResourceJournal(this.c)
    const beginning = await journal.prepare(initial)

    if (beginning instanceof Error) {
      return beginning
    }

    // 最初の従業員と雇用は公開 resource を正本として作り、表と期間はその投影として書く。
    const initialWorkforce = await new PublishedInitialWorkforce(this.c).prepare({
      employeeId: workforce.employeeId,
      employmentId: workforce.employmentId,
      officialName: command.employeeName,
      employeeCode: command.employeeCode,
      email: null,
      phone: null,
      employmentType: command.employmentType,
      status: "active",
      effectiveOn: CalendarDateValue.restore(command.effectiveOn),
      commandId: `initial-workforce:${workforce.actionId}`,
      actorAccountId: command.accountId,
      reason: command.reason,
      recordedAt: command.recordedAt,
      expectedOrganizationRevision: 1,
      actionId: workforce.actionId,
      businessDate: command.observedOn,
      lifecycleRevision: 0,
      earlier: [initial],
    })

    if (initialWorkforce instanceof Error) {
      return initialWorkforce
    }

    const completion = await journal.prepare(final, [initial, initialWorkforce.change])

    if (completion instanceof Error) {
      return completion
    }

    const accounts = new CompanyAccountResourceProjection(this.c).prepare(final)

    if (accounts instanceof Error) {
      return accounts
    }

    return {
      root,
      currentPeriodId,
      closeOriginal,
      beginning: [
        ...beginning.statements,
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyOrganizationResourceBindings} (organization_unit_id, organization_id, recorded_at) VALUES (${root.organizationUnitId}, ${CompanyOrganizationIdValue.DEFAULT}, ${command.recordedAt})`,
        ),
        beginning.commit,
      ],
      workforce: initialWorkforce,
      completion: [
        ...completion.statements,
        ...accounts,
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO company_assignment_resource_bindings
          (resource_id, organization_id, employee_id, resource_revision, recorded_at)
          VALUES (${CompanyIdValue.derive("assignment", workforce.assignmentPeriodId)}, ${CompanyOrganizationIdValue.DEFAULT}, ${workforce.employeeId}, 1, ${command.recordedAt})`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO company_assignment_period_bindings
          (period_id, resource_id, period_revision, source_revision) VALUES (${workforce.assignmentPeriodId}, ${CompanyIdValue.derive("assignment", workforce.assignmentPeriodId)}, 1, 1)`,
        ),
        ...responsibilities.bindings,
        completion.commit,
      ],
    }
  }
}
