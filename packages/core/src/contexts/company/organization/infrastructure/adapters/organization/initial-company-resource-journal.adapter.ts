import { openCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import { CompanyResponsibilityJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-responsibility-journal.adapter"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/restore-workforce-id.definition"
import { restoreOrgResponsibilityType } from "@open-base/core/company/workforce/domain/definitions/restore-org-responsibility-type.definition"
import { restoreCalendarDate } from "@open-base/core/company/kernel/domain/definitions/restore-calendar-date.definition"
import type { ResourceRevisionInput } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { CompanyBootstrapEntity } from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import type { OrganizationResourceAdoptionSnapshotValue } from "@open-base/core/company/organization/domain/values/organization-resource-adoption-snapshot.value"
import {
  CompanyConflictError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import { drizzle } from "drizzle-orm/d1"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import { deterministicCompanyId } from "@open-base/core/company/kernel/domain/definitions/deterministic-company-id.definition"
import { sql } from "drizzle-orm"
import { companyOrganizationResourceBindings } from "@open-base/core/database/schema/company/organization/resources"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Context = D1Database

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
    const source = snapshot.props.value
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
    )
      return new CompanyConflictError(
        "既存の会社情報は初期化で上書きできません",
        "company_bootstrap_conflict",
      )
    const write = command.props
    const originalRoot: ResourceRevisionInput = {
      organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
      type: "organization-unit",
      id: root.periodId,
      revision: root.revision,
      state: "active",
      effectiveFrom: restoreCalendarDate(root.startsOn),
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
      commandId: `bootstrap-root:${write.commandId}`,
      expectedRevision: 0,
      actorAccountId: write.accountId,
      reason: write.reason,
      recordedAt: write.recordedAt,
      resources: [originalRoot],
    })
    if (initial instanceof Error) return initial
    if (write.effectiveOn < root.startsOn)
      return new CompanyValidationError(
        "会社の組織履歴より前の在籍には履歴確認が必要です",
        "invalid_company_bootstrap_input",
      )
    const currentPeriodId = deterministicCompanyId("bootstrap-root", fingerprint)
    const closeOriginal = root.startsOn < write.observedOn
    const closedRoot: ResourceRevisionInput = {
      ...originalRoot,
      revision: 2,
      state: closeOriginal ? "active" : "void",
      effectiveTo: closeOriginal ? restoreCalendarDate(write.observedOn) : null,
    }
    const currentRoot: ResourceRevisionInput = {
      ...originalRoot,
      id: currentPeriodId,
      revision: 1,
      effectiveFrom: restoreCalendarDate(write.observedOn),
      attributes: { ...originalRoot.attributes, officialName: write.organizationName },
    }
    const responsibilities = await new CompanyResponsibilityJournalAdapter(this.c).prepare({
      employeeId: restoreWorkforceId("employee", workforce.employeeId),
      recordedAt: write.recordedAt,
      correctsActionId: null,
      connectNew: true,
      newOrganizationUnitIds: new Set([root.organizationUnitId]),
      changes: write.initialResponsibilities.map((code) => ({
        before: null,
        after: {
          periodId: restoreWorkforceId(
            "period",
            deterministicCompanyId(
              "bootstrap-responsibility",
              code.toLowerCase(),
              workforce.employeeId,
            ),
          ),
          revision: 1,
          employeeId: restoreWorkforceId("employee", workforce.employeeId),
          employmentId: restoreWorkforceId("employment", workforce.employmentId),
          organizationUnitId: restoreWorkforceId("organization_unit", root.organizationUnitId),
          responsibilityType: restoreOrgResponsibilityType(code),
          startsOn: restoreCalendarDate(write.observedOn),
          endsOn: null,
          isVoid: false,
          recordedByActionId: restoreWorkforceId(
            "personnel_action",
            deterministicCompanyId("bootstrap-organization", workforce.employeeId),
          ),
          recordedAt: write.recordedAt,
        },
      })),
    })
    if (responsibilities instanceof Error) return responsibilities
    const final = CompanyChangeValue.create({
      commandId: `bootstrap-company:${write.commandId}`,
      expectedRevision: 2,
      actorAccountId: write.accountId,
      reason: write.reason,
      recordedAt: write.recordedAt,
      resources: [
        ...responsibilities.resources,
        closedRoot,
        currentRoot,
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "account-employee-link",
          id: deterministicCompanyId("account-link", workforce.employeeId),
          revision: 1,
          state: "active",
          effectiveFrom: restoreCalendarDate(write.observedOn),
          effectiveTo: null,
          attributes: { accountId: write.accountId, employeeId: workforce.employeeId },
        },
        {
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          type: "assignment",
          id: deterministicCompanyId("assignment", workforce.assignmentPeriodId),
          revision: 1,
          state: "active",
          effectiveFrom: restoreCalendarDate(write.effectiveOn),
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
          effectiveFrom: restoreCalendarDate(write.observedOn),
          effectiveTo: null,
          attributes: {
            displayName: write.organizationName,
            representativeName: write.representativeName,
            locale: write.locale,
            timeZone: write.timeZone,
            fiscalYearStartMonth: write.fiscalYearStartMonth,
          },
        },
      ],
    })
    if (final instanceof Error) return final
    const journal = openCompanyResourceJournal({ database: drizzle(this.c), d1: this.c })
    const beginning = await journal.prepare(initial)
    if (beginning instanceof Error) return beginning
    const completion = await journal.prepare(final)
    if (completion instanceof Error) return completion
    return {
      root,
      currentPeriodId,
      closeOriginal,
      beginning: [
        ...beginning.statements,
        toD1Statement(
          this.c,
          sql`INSERT INTO ${companyOrganizationResourceBindings} (organization_unit_id, organization_id, recorded_at) VALUES (${root.organizationUnitId}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${write.recordedAt})`,
        ),
        beginning.commit,
      ],
      completion: [
        ...completion.statements,
        toD1Statement(
          this.c,
          sql`INSERT INTO company_assignment_resource_bindings
          (resource_id, organization_id, employee_id, resource_revision, recorded_at)
          VALUES (${deterministicCompanyId("assignment", workforce.assignmentPeriodId)}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${workforce.employeeId}, 1, ${write.recordedAt})`,
        ),
        toD1Statement(
          this.c,
          sql`INSERT INTO company_assignment_period_bindings
          (period_id, resource_id, period_revision, source_revision) VALUES (${workforce.assignmentPeriodId}, ${deterministicCompanyId("assignment", workforce.assignmentPeriodId)}, 1, 1)`,
        ),
        ...responsibilities.bindings,
        completion.commit,
      ],
    }
  }
}
