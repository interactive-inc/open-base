import type { Context } from "@open-base/core/lib/database/execution-context"
import { OrganizationReceiptsAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization-receipts.adapter"
import { lifecycleChanges } from "@open-base/core/database/statements/company/employment/lifecycle-changes"
import { organizationChanges } from "@open-base/core/database/statements/company/organization"
import { profileChanges } from "@open-base/core/database/statements/company/profile"
import type { CompanyBootstrapEntity } from "@open-base/core/company/organization/domain/entities/company-bootstrap.entity"
import {
  CompanyConflictError,
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { z } from "zod"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import { CompanyIdValue } from "@open-base/core/company/kernel/domain/values/company-id.value"
import { sql } from "drizzle-orm"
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

    const fingerprint = digest.value

    try {
      const replay = await this.replay(command.commandId, fingerprint)

      if (replay !== null) {
        return replay
      }

      const applied = await this.apply(command, fingerprint, canonical.toString()).catch(
        (cause: unknown) => this.unavailable(cause),
      )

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
  ): Promise<CompanyBootstrapResult | Error> {
    if (
      command.timeZone !== this.c.env.COMPANY_TIME_ZONE ||
      (await this.hasCompanyState(command))
    ) {
      return this.conflict()
    }

    const employeeId = this.c.var.uuid()
    const actionId = CompanyIdValue.derive("bootstrap-employee", employeeId)

    // 最初の雇用も、ほかの発令と同じ形で訂正できるようにする。
    const change = CompanyChangeValue.create({
      commandId: `lifecycle:${actionId}:0`,
      expectedRevision: 0,
      actorAccountId: command.accountId,
      reason: command.reason,
      recordedAt: command.recordedAt,
      resources: command.resourcesOf(employeeId),
    })

    if (change instanceof Error) {
      return change
    }

    const journal = await new CompanyResourceJournal(this.c).prepare(change)

    if (journal instanceof Error) {
      return journal
    }

    const actionRecordedAt = Math.floor(command.recordedAt / 1_000)

    const summary = CanonicalSystemJsonValue.create({
      kind: "initial_state",
      eventOn: command.effectiveOn,
      department: { code: command.rootOf(employeeId).code, name: command.organizationName },
      positionTitle: null,
      managerEmployeeCode: null,
      status: "active",
      employmentType: command.employmentType,
      employeeId,
      employmentId: change.resources.find((resource) => resource.type === "employment")?.id,
      actorAccountId: command.accountId,
      reason: command.reason,
    })

    if (summary instanceof Error) {
      return summary
    }

    const digest = await ProposalDigestValue.create(summary)

    await this.c.env.DB.batch([
      ...journal.statements,
      ...[
        profileChanges.registerBootstrapProfile({
          accountId: command.accountId,
          displayName: command.employeeName,
          recordedAt: command.recordedAt,
        }),
        lifecycleChanges.recordBootstrapAction({
          actionId,
          employeeId,
          eventOn: command.effectiveOn,
          recordedAt: actionRecordedAt,
          recordedByAccountId: command.accountId,
          payloadFingerprint: digest.value,
          summaryJson: summary.toString(),
        }),
        lifecycleChanges.initializeBootstrapRevision({ employeeId, updatedAt: actionRecordedAt }),
        organizationChanges.advanceRevision({ updatedAt: command.recordedAt }),
      ].map((statement) => toD1Statement(this.c.env.DB, statement)),
      new OrganizationReceiptsAdapter(this.c).prepareRecordBootstrapReceipt({
        commandId: command.commandId,
        actorAccountId: command.accountId,
        fingerprint,
        employeeId,
        organizationRevision: change.expectedRevision + 1,
        declarationJson: declaration,
        recordedAt: command.recordedAt,
      }),
      journal.commit,
    ])

    return { employeeId, organizationRevision: change.expectedRevision + 1, replayed: false }
  }

  /** 台帳に一つでも変更があるか、別の会社名を預かっていれば、初期化で上書きしない。 */
  private async hasCompanyState(command: CompanyBootstrapEntity): Promise<boolean> {
    return (
      (await toD1Statement(
        this.c.env.DB,
        sql`SELECT 1 FROM company_organizations WHERE id = ${CompanyOrganizationIdValue.DEFAULT}
          AND (revision > 0 OR name NOT IN ('', ${command.organizationName})
            OR representative_name NOT IN ('', ${command.representativeName}))`,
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
