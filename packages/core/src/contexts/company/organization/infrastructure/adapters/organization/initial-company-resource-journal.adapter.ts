import type { Context } from "@open-base/core/lib/database/execution-context"
import { OpenCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import { CompanyResponsibilityJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-responsibility-journal.adapter"
import { restoreOpaqueWorkforceId } from "@open-base/core/company/kernel/lib/opaque-workforce-id"
import { workforceResponsibilityType } from "@open-base/core/company/workforce/lib/workforce-responsibility-type"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CompanyBootstrapEntity } from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { OrganizationResourceAdoptionSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-resource-adoption-snapshot.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import { sql } from "drizzle-orm"
import { companyOrganizationResourceBindings } from "@open-base/core/database/schema/company/organization/resources"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 初期ルートの履歴を保全し、確認した会社名と会社文脈を同じ初期化へ保存する。 */
export class InitialCompanyResourceJournalAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async prepare(
    command: CompanyBootstrapEntity,
    snapshot: OrganizationResourceAdoptionSnapshotValue,
    fingerprint: string,
    workforce: Readonly<{ employeeId: string; employmentId: string; assignmentPeriodId: string }>,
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

    const originalRoot: ResourceRevisionInput = {
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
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

    const currentPeriodId = companyId.generateCompanyId("bootstrap-root", fingerprint)
    const closeOriginal = root.startsOn < command.observedOn

    const closedRoot: ResourceRevisionInput = {
      ...originalRoot,
      revision: 2,
      state: closeOriginal ? "active" : "void",
      effectiveTo: closeOriginal ? CalendarDateValue.restore(command.observedOn) : null,
    }

    const currentRoot: ResourceRevisionInput = {
      ...originalRoot,
      id: currentPeriodId,
      revision: 1,
      effectiveFrom: CalendarDateValue.restore(command.observedOn),
      attributes: { ...originalRoot.attributes, officialName: command.organizationName },
    }

    const responsibilities = await new CompanyResponsibilityJournalAdapter(this.c).prepare({
      employeeId: restoreOpaqueWorkforceId("employee", workforce.employeeId),
      recordedAt: command.recordedAt,
      correctsActionId: null,
      connectNew: true,
      newOrganizationUnitIds: new Set([root.organizationUnitId]),
      changes: command.initialResponsibilities.map((code) => ({
        before: null,
        after: {
          periodId: restoreOpaqueWorkforceId(
            "period",
            companyId.generateCompanyId(
              "bootstrap-responsibility",
              code.toLowerCase(),
              workforce.employeeId,
            ),
          ),
          revision: 1,
          employeeId: restoreOpaqueWorkforceId("employee", workforce.employeeId),
          employmentId: restoreOpaqueWorkforceId("employment", workforce.employmentId),
          organizationUnitId: restoreOpaqueWorkforceId(
            "organization_unit",
            root.organizationUnitId,
          ),
          responsibilityType: workforceResponsibilityType.restoreWorkforceResponsibilityType(code),
          startsOn: CalendarDateValue.restore(command.observedOn),
          endsOn: null,
          isVoid: false,
          recordedByActionId: restoreOpaqueWorkforceId(
            "personnel_action",
            companyId.generateCompanyId("bootstrap-organization", workforce.employeeId),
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
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "account-employee-link",
          id: companyId.generateCompanyId("account-link", workforce.employeeId),
          revision: 1,
          state: "active",
          effectiveFrom: CalendarDateValue.restore(command.observedOn),
          effectiveTo: null,
          attributes: { accountId: command.accountId, employeeId: workforce.employeeId },
        },
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "assignment",
          id: companyId.generateCompanyId("assignment", workforce.assignmentPeriodId),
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
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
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

    const journal = new OpenCompanyResourceJournal(this.c)
    const beginning = await journal.prepare(initial)

    if (beginning instanceof Error) {
      return beginning
    }

    const completion = await journal.prepare(final)

    if (completion instanceof Error) {
      return completion
    }

    return {
      root,
      currentPeriodId,
      closeOriginal,
      beginning: [
        ...beginning.statements,
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyOrganizationResourceBindings} (organization_unit_id, organization_id, recorded_at) VALUES (${root.organizationUnitId}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${command.recordedAt})`,
        ),
        beginning.commit,
      ],
      completion: [
        ...completion.statements,
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO company_assignment_resource_bindings
          (resource_id, organization_id, employee_id, resource_revision, recorded_at)
          VALUES (${companyId.generateCompanyId("assignment", workforce.assignmentPeriodId)}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${workforce.employeeId}, 1, ${command.recordedAt})`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO company_assignment_period_bindings
          (period_id, resource_id, period_revision, source_revision) VALUES (${workforce.assignmentPeriodId}, ${companyId.generateCompanyId("assignment", workforce.assignmentPeriodId)}, 1, 1)`,
        ),
        ...responsibilities.bindings,
        completion.commit,
      ],
    }
  }
}
