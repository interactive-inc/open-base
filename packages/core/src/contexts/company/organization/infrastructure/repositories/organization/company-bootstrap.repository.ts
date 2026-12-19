import { OrganizationReceiptsAdapter } from "@/contexts/company/organization/infrastructure/adapters/organization/organization-receipts.adapter"
import { lifecycleChanges } from "@/database/statements/company/personnel/lifecycle-changes"
import { profileChanges } from "@/database/statements/company/profiles/profile-changes"
import { openPublishedInitialWorkforce } from "@/contexts/company/workforce/interface/operations/open-published-initial-workforce"
import type { CompanyBootstrapEntity } from "@/contexts/company/organization/domain/entities/company-bootstrap.entity"
import {
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@/contexts/company/ledger/domain/errors"
import { InitialCompanyResourceJournalAdapter } from "@/contexts/company/organization/infrastructure/adapters/organization/initial-company-resource-journal.adapter"
import { OrganizationResourceAdoptionSnapshotAdapter } from "@/contexts/company/organization/infrastructure/adapters/organization/organization-resource-adoption-snapshot.adapter"
import { restoreCalendarDate } from "@/contexts/company/ledger/domain/definitions/restore-calendar-date.definition"
import { CanonicalSystemJsonValue } from "@/contexts/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@/contexts/system/workflow/domain/values/workflow/proposal-digest.value"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@/contexts/company/ledger/domain/definitions/company-organization-identity.definition"
import { deterministicCompanyId } from "@/contexts/company/ledger/domain/definitions/deterministic-company-id.definition"

type Context = Readonly<{
  env: Readonly<{ DB: D1Database; COMPANY_TIME_ZONE?: string }>
  /** 合成元が解決したSystem資格などの条件を、Companyの保存と同じtransactionで照合する。 */
  commitAssertions?: ReadonlyArray<D1PreparedStatement>
}>
export type CompanyBootstrapResult = Readonly<{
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
  ): Promise<CompanyBootstrapResult | CompanyOperationError> {
    const canonical = CanonicalSystemJsonValue.create({
      ...command.props,
      recordedAt: null,
      observedOn: null,
    })
    if (canonical instanceof Error) return this.unavailable(canonical)
    const digest = await ProposalDigestValue.create(canonical)
    if (digest instanceof Error) return this.unavailable(digest)
    const fingerprint = digest.toString()
    try {
      const replay = await this.replay(command.props.commandId, fingerprint)
      if (replay !== null) return replay
      const applied = await this.apply(command, fingerprint, canonical.toString()).catch(
        (cause: unknown) => this.unavailable(cause),
      )
      if (!(applied instanceof Error)) return applied
      const raced = await this.replay(command.props.commandId, fingerprint)
      if (raced !== null) return raced
      if (await this.hasCompanyState(command)) return this.conflict()
      return applied instanceof CompanyConflictError || applied instanceof CompanyValidationError
        ? applied
        : this.unavailable(applied)
    } catch (cause) {
      return this.unavailable(cause)
    }
  }
  private async apply(command: CompanyBootstrapEntity, fingerprint: string, declaration: string) {
    const write = command.props
    if (write.timeZone !== this.c.env.COMPANY_TIME_ZONE || (await this.hasCompanyState(command)))
      return this.conflict()
    const rootId = await this.c.env.DB.prepare(
      "SELECT organization_unit_id FROM company_organization_unit_period_versions WHERE kind = 'COMPANY' LIMIT 1",
    ).first<string>("organization_unit_id")
    if (rootId === null) return this.conflict()
    const snapshots = new OrganizationResourceAdoptionSnapshotAdapter(this.c.env.DB)
    const snapshot = await snapshots.find(rootId)
    if (snapshot instanceof Error) return this.unavailable(snapshot)
    if (snapshot === null) return this.conflict()
    const employeeId = crypto.randomUUID()
    const employmentId = crypto.randomUUID()
    const assignmentPeriodId = deterministicCompanyId("bootstrap-assignment", employeeId)
    const companyResources = await new InitialCompanyResourceJournalAdapter(this.c.env.DB).prepare(
      command,
      snapshot,
      fingerprint,
      { employeeId, employmentId, assignmentPeriodId },
    )
    if (companyResources instanceof Error) return companyResources
    const actionId = deterministicCompanyId("bootstrap-employee", employeeId)
    const organizationActionId = deterministicCompanyId("bootstrap-organization", employeeId)
    const recordedAt = write.recordedAt
    const actionRecordedAt = Math.floor(recordedAt / 1_000)
    const summary = CanonicalSystemJsonValue.create({
      kind: "initial_state",
      eventOn: write.effectiveOn,
      department: { code: companyResources.root.code, name: write.organizationName },
      positionTitle: null,
      managerEmployeeCode: null,
      status: "active",
      employmentType: write.employmentType,
      employeeId,
      employmentId,
      actorAccountId: write.accountId,
      reason: write.reason,
    })
    if (summary instanceof Error) return summary
    const digest = await ProposalDigestValue.create(summary)
    if (digest instanceof Error) return digest
    const summaryJson = summary.toString()
    // 最初の従業員と雇用は公開 resource を正本として作り、表と期間はその投影として書く。
    const initialWorkforce = await openPublishedInitialWorkforce(this.c.env.DB).prepare({
      employeeId,
      employmentId,
      officialName: write.employeeName,
      employeeCode: write.employeeCode,
      email: null,
      phone: null,
      employmentType: write.employmentType,
      status: "active",
      effectiveOn: restoreCalendarDate(write.effectiveOn),
      commandId: `initial-workforce:${actionId}`,
      actorAccountId: write.accountId,
      reason: write.reason,
      recordedAt: write.recordedAt,
      expectedOrganizationRevision: 1,
      actionId,
      businessDate: write.observedOn,
      lifecycleRevision: 0,
    })
    if (initialWorkforce instanceof Error) return initialWorkforce

    const statements: D1PreparedStatement[] = [
      ...(this.c.commitAssertions ?? []),
      snapshots.prepareGuard(snapshot),
      this.c.env.DB.prepare(`SELECT CASE WHEN
        NOT EXISTS (SELECT 1 FROM company_employees) AND
        EXISTS (SELECT 1 FROM company_organizations WHERE id = '${COMPANY_DEFAULT_ORGANIZATION_ID}' AND revision = 0 AND name IN ('', ?1) AND representative_name IN ('', ?2)) AND
        (SELECT count(*) FROM company_organization_units) = 1 AND
        (SELECT count(*) FROM company_organization_unit_period_versions) = 1 AND
        NOT EXISTS (SELECT 1 FROM company_organization_assignment_period_versions) AND
        NOT EXISTS (SELECT 1 FROM company_organization_responsibility_period_versions)
        THEN 1 ELSE json_extract('', '$') END`).bind(
        write.organizationName,
        write.representativeName,
      ),
      ...companyResources.beginning,
      ...initialWorkforce.identityStatements,
      profileChanges.prepareLinkBootstrapEmployee(this.c.env.DB).bind(write.accountId, employeeId),
      profileChanges
        .prepareRegisterBootstrapProfile(this.c.env.DB)
        .bind(write.accountId, write.employeeName, recordedAt),
      lifecycleChanges
        .prepareRecordBootstrapAction(this.c.env.DB)
        .bind(
          actionId,
          employeeId,
          write.effectiveOn,
          actionRecordedAt,
          write.accountId,
          digest.toString(),
          summaryJson,
        ),
      lifecycleChanges
        .prepareInitializeBootstrapRevision(this.c.env.DB)
        .bind(employeeId, actionRecordedAt),
      ...initialWorkforce.employmentStatements,
      ...initialWorkforce.commitStatements,
      this.c.env.DB.prepare(
        `INSERT INTO company_organization_change_operations
             (id, expected_revision, change_count, applied_count, resulting_revision,
              status, recorded_at, request_fingerprint, actor_account_id, reason,
              evidence_references_json)
           SELECT ?1, revision, ?6, 0, revision + ?6, 'PENDING', ?2, ?3, ?4, ?5, '[]'
           FROM company_organization_lifecycle_states WHERE id = 1`,
      ).bind(
        organizationActionId,
        recordedAt,
        fingerprint,
        write.accountId,
        write.reason,
        3 + write.initialResponsibilities.length,
      ),
      this.c.env.DB.prepare(`INSERT INTO company_organization_unit_period_versions
        (period_id, revision, organization_unit_id, code, official_name, kind, parent_organization_unit_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (?1, 2, ?2, ?3, ?4, 'COMPANY', NULL, ?5, ?8, ?9, ?6, ?7)`).bind(
        companyResources.root.periodId,
        companyResources.root.organizationUnitId,
        companyResources.root.code,
        companyResources.root.officialName,
        companyResources.root.startsOn,
        organizationActionId,
        recordedAt,
        companyResources.closeOriginal ? write.observedOn : null,
        companyResources.closeOriginal ? 0 : 1,
      ),
      this.c.env.DB.prepare(`INSERT INTO company_organization_unit_period_versions
        (period_id, revision, organization_unit_id, code, official_name, kind, parent_organization_unit_id, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (?1, 1, ?2, ?3, ?4, 'COMPANY', NULL, ?5, NULL, 0, ?6, ?7)`).bind(
        companyResources.currentPeriodId,
        companyResources.root.organizationUnitId,
        companyResources.root.code,
        write.organizationName,
        write.observedOn,
        organizationActionId,
        recordedAt,
      ),
      this.c.env.DB.prepare(
        `INSERT INTO company_organization_assignment_period_versions
             (period_id, revision, employment_id, employee_id, organization_unit_id,
              assignment_type, position_title, manager_employee_id, starts_on, ends_on,
              is_void, recorded_by_action_id, recorded_at)
           VALUES (?1, 1, ?2, ?3, ?7, 'PRIMARY', NULL, NULL, ?4,
                   NULL, 0, ?5, ?6)`,
      ).bind(
        assignmentPeriodId,
        employmentId,
        employeeId,
        write.effectiveOn,
        organizationActionId,
        recordedAt,
        companyResources.root.organizationUnitId,
      ),
      ...write.initialResponsibilities.map((responsibilityType) =>
        this.c.env.DB.prepare(`INSERT INTO company_organization_responsibility_period_versions
        (period_id, revision, employment_id, employee_id, organization_unit_id, responsibility_type, starts_on, ends_on, is_void, recorded_by_action_id, recorded_at)
        VALUES (?1, 1, ?2, ?3, ?4, ?5, ?6, NULL, 0, ?7, ?8)`).bind(
          deterministicCompanyId(
            "bootstrap-responsibility",
            responsibilityType.toLowerCase(),
            employeeId,
          ),
          employmentId,
          employeeId,
          companyResources.root.organizationUnitId,
          responsibilityType,
          write.observedOn,
          organizationActionId,
          recordedAt,
        ),
      ),
      ...companyResources.completion,
      this.c.env.DB.prepare(
        `UPDATE company_organization_change_operations
           SET status = 'COMPLETED'
           WHERE id = ?1 AND status = 'PENDING'`,
      ).bind(organizationActionId),
      new OrganizationReceiptsAdapter(this.c.env.DB)
        .prepareRecordBootstrapReceipt()
        .bind(
          write.commandId,
          write.accountId,
          fingerprint,
          employeeId,
          declaration,
          snapshot.props.sourceJson,
          recordedAt,
        ),
    ]

    const results = await this.c.env.DB.batch(statements)
    if (results.length !== statements.length || results.some((result) => !result.success))
      return this.unavailable(new Error("Company bootstrap batch did not succeed"))
    return { employeeId, organizationRevision: 3, replayed: false }
  }
  private async hasCompanyState(command: CompanyBootstrapEntity): Promise<boolean> {
    return (
      (await this.c.env.DB.prepare(`SELECT 1 FROM company_employees
      UNION ALL SELECT 1 FROM company_organizations WHERE id = '${COMPANY_DEFAULT_ORGANIZATION_ID}' AND (revision > 0 OR name NOT IN ('', ?1) OR representative_name NOT IN ('', ?2))
      UNION ALL SELECT 1 WHERE (SELECT count(*) FROM company_organization_units) <> 1
        OR (SELECT count(*) FROM company_organization_unit_period_versions) <> 1
        OR EXISTS (SELECT 1 FROM company_organization_assignment_period_versions)
        OR EXISTS (SELECT 1 FROM company_organization_responsibility_period_versions)
      LIMIT 1`)
        .bind(command.props.organizationName, command.props.representativeName)
        .first()) !== null
    )
  }
  private async replay(
    commandId: string,
    fingerprint: string,
  ): Promise<CompanyBootstrapResult | CompanyConflictError | null> {
    const row = await this.c.env.DB.prepare(
      "SELECT fingerprint, employee_id, organization_revision FROM company_bootstrap_receipts WHERE command_id = ?1",
    )
      .bind(commandId)
      .first()
    if (row === null) return null
    const receipt = receiptSchema.parse(row)
    if (receipt.fingerprint !== fingerprint) return this.conflict()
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
