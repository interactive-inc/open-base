import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationReceiptsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/organization-receipts.adapter"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { profileChanges } from "@open-base/core/database/statements/company/profile/profile-changes"
import { OpenPublishedInitialWorkforce } from "@open-base/core/company/workforce/interface/operations/open-published-initial-workforce"
import type { CompanyBootstrapEntity } from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import {
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { InitialCompanyResourceJournalAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/initial-company-resource-journal.adapter"
import { OrganizationResourceAdoptionSnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/organization-resource-adoption-snapshot.adapter"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { companyId } from "@open-base/core/company/kernel/lib/company-id"
import { sql } from "drizzle-orm"
import { organizationLifecycleState } from "@open-base/core/database/schema/company/organization/lifecycle"
import {
  organizationAssignmentPeriodVersions,
  organizationChangeOperations,
  organizationResponsibilityPeriodVersions,
  organizationUnitPeriodVersions,
  organizationUnits,
} from "@open-base/core/database/schema/company/organization/organization"
import { companyBootstrapReceipts } from "@open-base/core/database/schema/company/organization/receipts"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type CompanyBootstrapResult = Readonly<{
  employeeId: string
  organizationRevision: number
  replayed: boolean
}>
const receiptSchema = z.object({
  fingerprint: z.string(),
  employee_id: z.string(),
  organization_revision: z.number().int().positive(),
})

/** 空のCompanyの確認済み初期事実・公開履歴・再送結果を一つのtransactionで確定する。 */
export class CompanyBootstrapRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async initialize(
    command: CompanyBootstrapEntity,
    commitAssertions?: ReadonlyArray<D1PreparedStatement>,
  ): Promise<CompanyBootstrapResult | CompanyOperationError> {
    const canonical = CanonicalSystemJsonValue.create({
      commandId: command.commandId,
      accountId: command.accountId,
      employeeCode: command.employeeCode,
      employeeName: command.employeeName,
      organizationName: command.organizationName,
      representativeName: command.representativeName,
      initialResponsibilities: command.initialResponsibilities,
      effectiveOn: command.effectiveOn,
      employmentType: command.employmentType,
      locale: command.locale,
      timeZone: command.timeZone,
      fiscalYearStartMonth: command.fiscalYearStartMonth,
      reason: command.reason,
      recordedAt: null,
      observedOn: null,
    })

    if (canonical instanceof Error) {
      return this.unavailable(canonical)
    }

    const digest = await ProposalDigestValue.create(canonical)

    if (digest instanceof Error) {
      return this.unavailable(digest)
    }

    const fingerprint = digest.toString()

    try {
      const replay = await this.replay(command.commandId, fingerprint)

      if (replay !== null) {
        return replay
      }

      const applied = await this.apply(
        command,
        fingerprint,
        canonical.toString(),
        commitAssertions,
      ).catch((cause: unknown) => this.unavailable(cause))

      if (!(applied instanceof Error)) {
        return applied
      }

      const raced = await this.replay(command.commandId, fingerprint)

      if (raced !== null) {
        return raced
      }

      if (await this.hasCompanyState(command)) {
        return this.conflict()
      }

      return applied instanceof CompanyConflictError || applied instanceof CompanyValidationError
        ? applied
        : this.unavailable(applied)
    } catch (cause) {
      return this.unavailable(cause)
    }
  }
  private async apply(
    command: CompanyBootstrapEntity,
    fingerprint: string,
    declaration: string,
    commitAssertions?: ReadonlyArray<D1PreparedStatement>,
  ) {
    const db = this.c.env.DB

    if (
      command.timeZone !== this.c.env.COMPANY_TIME_ZONE ||
      (await this.hasCompanyState(command))
    ) {
      return this.conflict()
    }

    const rootId = await toD1Statement(
      db,
      sql`SELECT organization_unit_id FROM ${organizationUnitPeriodVersions} WHERE kind = 'COMPANY' LIMIT 1`,
    ).first<string>("organization_unit_id")

    if (rootId === null) {
      return this.conflict()
    }

    const snapshots = new OrganizationResourceAdoptionSnapshotAdapter(this.c)
    const snapshot = await snapshots.find(rootId)

    if (snapshot instanceof Error) {
      return this.unavailable(snapshot)
    }

    if (snapshot === null) {
      return this.conflict()
    }

    const employeeId = this.c.var.uuid()
    const employmentId = this.c.var.uuid()
    const assignmentPeriodId = companyId.generateCompanyId("bootstrap-assignment", employeeId)

    const companyResources = await new InitialCompanyResourceJournalAdapter(this.c).prepare(
      command,
      snapshot,
      fingerprint,
      { employeeId, employmentId, assignmentPeriodId },
    )

    if (companyResources instanceof Error) {
      return companyResources
    }

    const actionId = companyId.generateCompanyId("bootstrap-employee", employeeId)
    const organizationActionId = companyId.generateCompanyId("bootstrap-organization", employeeId)
    const recordedAt = command.recordedAt
    const actionRecordedAt = Math.floor(recordedAt / 1_000)

    const summary = CanonicalSystemJsonValue.create({
      kind: "initial_state",
      eventOn: command.effectiveOn,
      department: { code: companyResources.root.code, name: command.organizationName },
      positionTitle: null,
      managerEmployeeCode: null,
      status: "active",
      employmentType: command.employmentType,
      employeeId,
      employmentId,
      actorAccountId: command.accountId,
      reason: command.reason,
    })

    if (summary instanceof Error) {
      return summary
    }

    const digest = await ProposalDigestValue.create(summary)

    if (digest instanceof Error) {
      return digest
    }

    const summaryJson = summary.toString()
    const changeCount = 3 + command.initialResponsibilities.length

    // 最初の従業員と雇用は公開 resource を正本として作り、表と期間はその投影として書く。
    const initialWorkforce = await new OpenPublishedInitialWorkforce(this.c).prepare({
      employeeId,
      employmentId,
      officialName: command.employeeName,
      employeeCode: command.employeeCode,
      email: null,
      phone: null,
      employmentType: command.employmentType,
      status: "active",
      effectiveOn: CalendarDateValue.restore(command.effectiveOn),
      commandId: `initial-workforce:${actionId}`,
      actorAccountId: command.accountId,
      reason: command.reason,
      recordedAt: command.recordedAt,
      expectedOrganizationRevision: 1,
      actionId,
      businessDate: command.observedOn,
      lifecycleRevision: 0,
    })

    if (initialWorkforce instanceof Error) {
      return initialWorkforce
    }

    const statements: D1PreparedStatement[] = [
      ...(commitAssertions ?? []),
      snapshots.prepareGuard(snapshot),
      toD1Statement(
        db,
        sql`SELECT CASE WHEN
        NOT EXISTS (SELECT 1 FROM company_employees) AND
        EXISTS (SELECT 1 FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND revision = 0 AND name IN ('', ${command.organizationName}) AND representative_name IN ('', ${command.representativeName})) AND
        (SELECT count(*) FROM ${organizationUnits}) = 1 AND
        (SELECT count(*) FROM ${organizationUnitPeriodVersions}) = 1 AND
        NOT EXISTS (SELECT 1 FROM ${organizationAssignmentPeriodVersions}) AND
        NOT EXISTS (SELECT 1 FROM ${organizationResponsibilityPeriodVersions})
        THEN 1 ELSE json_extract('', '$') END`,
      ),
      ...companyResources.beginning,
      ...initialWorkforce.identityStatements,
      toD1Statement(
        this.c.env.DB,
        profileChanges.linkBootstrapEmployee({ accountId: command.accountId, employeeId }),
      ),
      toD1Statement(
        this.c.env.DB,
        profileChanges.registerBootstrapProfile({
          accountId: command.accountId,
          displayName: command.employeeName,
          recordedAt,
        }),
      ),
      toD1Statement(
        this.c.env.DB,
        lifecycleChanges.recordBootstrapAction({
          actionId,
          employeeId,
          eventOn: command.effectiveOn,
          recordedAt: actionRecordedAt,
          recordedByAccountId: command.accountId,
          payloadFingerprint: digest.toString(),
          summaryJson,
        }),
      ),
      toD1Statement(
        this.c.env.DB,
        lifecycleChanges.initializeBootstrapRevision({ employeeId, updatedAt: actionRecordedAt }),
      ),
      ...initialWorkforce.employmentStatements,
      ...initialWorkforce.commitStatements,
      toD1Statement(
        db,
        sql`INSERT INTO ${organizationChangeOperations}
             (id, expected_revision, change_count, applied_count, resulting_revision,
              status, recorded_at, request_fingerprint, actor_account_id, reason,
              evidence_references_json)
           SELECT ${organizationActionId}, revision, ${changeCount}, 0, revision + ${changeCount}, 'PENDING',
             ${recordedAt}, ${fingerprint}, ${command.accountId}, ${command.reason}, '[]'
           FROM ${organizationLifecycleState} WHERE id = 1`,
      ),
      toD1Statement(
        db,
        sql`INSERT INTO ${organizationUnitPeriodVersions}
        (period_id, revision, organization_unit_id, code, official_name, kind, parent_organization_unit_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (${companyResources.root.periodId}, 2, ${companyResources.root.organizationUnitId}, ${companyResources.root.code},
          ${companyResources.root.officialName}, 'COMPANY', NULL, ${companyResources.root.startsOn},
          ${companyResources.closeOriginal ? command.observedOn : null}, ${companyResources.closeOriginal ? 0 : 1},
          ${organizationActionId}, ${recordedAt})`,
      ),
      toD1Statement(
        db,
        sql`INSERT INTO ${organizationUnitPeriodVersions}
        (period_id, revision, organization_unit_id, code, official_name, kind, parent_organization_unit_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (${companyResources.currentPeriodId}, 1, ${companyResources.root.organizationUnitId}, ${companyResources.root.code},
          ${command.organizationName}, 'COMPANY', NULL, ${command.observedOn}, NULL, 0, ${organizationActionId}, ${recordedAt})`,
      ),
      toD1Statement(
        db,
        sql`INSERT INTO ${organizationAssignmentPeriodVersions}
             (period_id, revision, employment_id, employee_id, organization_unit_id,
              assignment_type, position_title, manager_employee_id, starts_on, ends_on,
              is_void, recorded_by_action_id, recorded_at)
           VALUES (${assignmentPeriodId}, 1, ${employmentId}, ${employeeId}, ${companyResources.root.organizationUnitId},
                   'PRIMARY', NULL, NULL, ${command.effectiveOn}, NULL, 0, ${organizationActionId}, ${recordedAt})`,
      ),
      ...command.initialResponsibilities.map((responsibilityType) =>
        toD1Statement(
          db,
          sql`INSERT INTO ${organizationResponsibilityPeriodVersions}
        (period_id, revision, employment_id, employee_id, organization_unit_id, responsibility_type, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (${companyId.generateCompanyId("bootstrap-responsibility", responsibilityType.toLowerCase(), employeeId)},
          1, ${employmentId}, ${employeeId}, ${companyResources.root.organizationUnitId}, ${responsibilityType},
          ${command.observedOn}, NULL, 0, ${organizationActionId}, ${recordedAt})`,
        ),
      ),
      ...companyResources.completion,
      toD1Statement(
        db,
        sql`UPDATE ${organizationChangeOperations}
           SET status = 'COMPLETED'
           WHERE id = ${organizationActionId} AND status = 'PENDING'`,
      ),
      new OrganizationReceiptsAdapter(this.c).prepareRecordBootstrapReceipt({
        commandId: command.commandId,
        actorAccountId: command.accountId,
        fingerprint,
        employeeId,
        declarationJson: declaration,
        sourceJson: snapshot.sourceJson,
        recordedAt,
      }),
    ]

    const results = await this.c.env.DB.batch(statements)

    if (results.length !== statements.length || results.some((result) => !result.success)) {
      return this.unavailable(new Error("Company bootstrap batch did not succeed"))
    }

    return { employeeId, organizationRevision: 3, replayed: false }
  }
  private async hasCompanyState(command: CompanyBootstrapEntity): Promise<boolean> {
    return (
      (await toD1Statement(
        this.c.env.DB,
        sql`SELECT 1 FROM company_employees
      UNION ALL SELECT 1 FROM company_organizations WHERE id = ${COMPANY_DEFAULT_ORGANIZATION_ID}
        AND (revision > 0 OR name NOT IN ('', ${command.organizationName}) OR representative_name NOT IN ('', ${command.representativeName}))
      UNION ALL SELECT 1 WHERE (SELECT count(*) FROM ${organizationUnits}) <> 1
        OR (SELECT count(*) FROM ${organizationUnitPeriodVersions}) <> 1
        OR EXISTS (SELECT 1 FROM ${organizationAssignmentPeriodVersions})
        OR EXISTS (SELECT 1 FROM ${organizationResponsibilityPeriodVersions})
      LIMIT 1`,
      ).first()) !== null
    )
  }
  private async replay(
    commandId: string,
    fingerprint: string,
  ): Promise<CompanyBootstrapResult | CompanyConflictError | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT fingerprint, employee_id, organization_revision FROM ${companyBootstrapReceipts} WHERE command_id = ${commandId}`,
    ).first()

    if (row === null) {
      return null
    }

    const receipt = receiptSchema.parse(row)

    if (receipt.fingerprint !== fingerprint) {
      return this.conflict()
    }

    return {
      employeeId: receipt.employee_id,
      organizationRevision: receipt.organization_revision,
      replayed: true,
    }
  }
  private conflict(): CompanyConflictError {
    return new CompanyConflictError(
      "初期化の内容または会社情報を確認してください",
      "company_bootstrap_conflict",
    )
  }
  private unavailable(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "会社の初期化を保存できません",
      "company_bootstrap_unavailable",
      { cause },
    )
  }
}
