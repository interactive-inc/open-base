import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyEmployeeResourceAdoptions,
  companyWorkforceResourceBindings,
} from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { sql } from "drizzle-orm"
import { journalChanges } from "@open-base/core/database/statements/company/revision/journal-changes"
import { EMPLOYEE_RESOURCE_ADOPTION_BATCH_MAX_BYTES } from "@open-base/core/company/workforce/domain/catalogs/employee-resource-adoption-batch-limit.catalog"
import type { EmployeeResourceAdoptionBatchEntity } from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption-batch.entity"
import type { EmployeeResourceAdoptionConfirmation } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-correction.value"
import { EmployeeResourceAdoptionTerminationAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee-resource-adoption/employee-resource-adoption-termination.adapter"
import { EmployeeResourceAdoptionCorrectionAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee-resource-adoption/employee-resource-adoption-correction.adapter"
import type { EmployeeResourceAdoptionSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-snapshot.value"
import {
  CompanyConflictError,
  CompanyNotFoundError,
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { EmployeeResourceAdoptionSnapshotAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee-resource-adoption/employee-resource-adoption-snapshot.adapter"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"

type Context = Readonly<{ env: Readonly<{ DB: D1Database; COMPANY_TIME_ZONE?: string }> }>
export type EmployeeResourceAdoptionBatchResult = Readonly<{
  employeeIds: ReadonlyArray<string>
  organizationRevision: number
  replayed: boolean
}>
type Confirmed = EmployeeResourceAdoptionConfirmation &
  Readonly<{ snapshot: EmployeeResourceAdoptionSnapshotValue }>

/** 全員の照合・接続・証跡を同じtransactionで保存し、会社版を一度だけ進める。 */
export class EmployeeResourceAdoptionBatchRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async adopt(
    command: EmployeeResourceAdoptionBatchEntity,
  ): Promise<EmployeeResourceAdoptionBatchResult | CompanyOperationError> {
    const canonical = CanonicalSystemJsonValue.create({
      operation: "employee-resource-adoption-batch",
      ...command.props,
      recordedAt: null,
    })
    if (canonical instanceof Error) return this.unavailable(canonical)
    const digest = await ProposalDigestValue.create(canonical)
    if (digest instanceof Error) return this.unavailable(digest)
    const fingerprint = digest.toString()
    const snapshots = new EmployeeResourceAdoptionSnapshotAdapter(this.c.env.DB)
    const employeeIds = command.props.employees.map((employee) => employee.employeeId)
    try {
      const replay = await this.replay(command, fingerprint)
      if (replay !== null) return replay
      const today = resolveCompanyBusinessDate({
        now: new Date(command.props.recordedAt).toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })
      if (today instanceof Error) return this.unavailable(today)
      if (today !== command.props.observedOn) return this.conflict()
      const sources = await snapshots.findMany(employeeIds)
      if (sources instanceof CompanyValidationError) return sources
      if (sources instanceof Error) return this.unavailable(sources)
      if (sources.length !== employeeIds.length)
        return new CompanyNotFoundError("従業員が見つかりません", "employee_not_found")

      const confirmed: Confirmed[] = []
      for (const [index, snapshot] of sources.entries()) {
        const employee = command.confirm(
          snapshot,
          `employee-adoption-batch:${fingerprint}:${index}`,
        )
        if (employee instanceof CompanyValidationError || employee instanceof CompanyConflictError)
          return employee
        if (employee instanceof Error) return this.unavailable(employee)
        confirmed.push({ ...employee, snapshot })
      }
      const payloads = this.preparePayloads(
        confirmed,
        fingerprint,
        command.props.expectedRevision + command.revisionCount,
      )
      if (payloads instanceof Error) return payloads
      const organizationRevision = command.props.expectedRevision + command.revisionCount
      const correctionStatements = new EmployeeResourceAdoptionCorrectionAdapter(
        this.c.env.DB,
      ).prepare({
        confirmed,
        commandId: `employee-adoption-batch:${command.props.commandId}`,
        partCommandPrefix: `employee-adoption-batch-part:${fingerprint}`,
        organizationRevision: command.props.expectedRevision + 1,
      })
      if (correctionStatements instanceof Error) return correctionStatements
      const terminationStatements = confirmed.some((entry) => entry.termination !== null)
        ? payloads.flatMap((payload) =>
            new EmployeeResourceAdoptionTerminationAdapter(this.c.env.DB).prepare(payload),
          )
        : []
      const statements: D1PreparedStatement[] = [
        ...payloads.map((payload) => snapshots.prepareBatchGuard(payload)),
        toD1Statement(
          this.c.env.DB,
          journalChanges.recordAdoptionReceipt({
            commandId: `employee-adoption-batch:${command.props.commandId}`,
            fingerprint,
            expectedRevision: command.props.expectedRevision,
            organizationRevision: command.props.expectedRevision + 1,
            recordedAt: command.props.recordedAt,
          }),
        ),
        ...terminationStatements,
        ...correctionStatements,
        ...payloads.map((payload) => this.prepareBindings(payload)),
        ...this.prepareRevisions(command, fingerprint),
        ...payloads.map((payload) => this.prepareReceipts(payload)),
      ]
      if (statements.length > 100) return this.tooLarge()
      await this.c.env.DB.batch(statements)
      return { employeeIds, organizationRevision, replayed: false }
    } catch (cause) {
      try {
        const replay = await this.replay(command, fingerprint)
        if (replay !== null) return replay
        const current = await snapshots.findMany(employeeIds)
        if (
          !(current instanceof Error) &&
          (current.length !== employeeIds.length ||
            current.some(
              (snapshot) =>
                command.props.employees.find(
                  (employee) => employee.employeeId === snapshot.props.value.employee.id,
                )?.snapshotDigest !== snapshot.props.digest,
            ))
        )
          return this.conflict()
      } catch {
        return this.unavailable(cause)
      }
      return this.unavailable(cause)
    }
  }

  private preparePayloads(
    confirmed: ReadonlyArray<Confirmed>,
    fingerprint: string,
    organizationRevision: number,
  ): ReadonlyArray<string> | CompanyValidationError {
    const chunks: Array<{ rows: string[]; bytes: number }> = [{ rows: [], bytes: 2 }]
    const size = { total: 0 }
    for (const entry of confirmed) {
      const latest = new Map<string, (typeof entry.heads)[number]>()
      for (const resource of entry.heads) {
        if (resource.type !== "person") latest.set(`${resource.type}:${resource.id}`, resource)
      }
      const row = JSON.stringify({
        commandId: entry.command.props.commandId,
        employeeId: entry.command.props.employeeId,
        fingerprint,
        actorAccountId: entry.command.props.actorAccountId,
        reason: entry.command.props.reason,
        expectedRevision: entry.command.props.expectedRevision,
        organizationRevision,
        observedOn: entry.command.props.observedOn,
        snapshotDigest: entry.snapshot.props.digest,
        sourceJson: entry.snapshot.props.sourceJson,
        recordedAt: entry.command.props.recordedAt,
        lifecycleRevision:
          entry.termination?.props.source.lifecycleRevision ??
          entry.snapshot.props.value.lifecycleRevision,
        termination:
          entry.termination === null
            ? null
            : {
                employment: entry.termination.props.employment,
                status: entry.termination.props.status,
                previousActionId: entry.termination.props.previousActionId,
                actionId: crypto.randomUUID(),
                resource: entry.heads.find(
                  (resource) =>
                    resource.type === "employment" &&
                    resource.id === entry.termination?.props.employment.periodId,
                ),
              },
        corrections: entry.corrections,
        bindings: [...latest.values()].map((resource) => ({
          type: resource.type,
          id: resource.id,
          revision: resource.revision,
        })),
      })
      const bytes = new TextEncoder().encode(row).length + 1
      size.total += bytes
      if (bytes + 2 > 1_750_000 || size.total > EMPLOYEE_RESOURCE_ADOPTION_BATCH_MAX_BYTES)
        return this.tooLarge()
      if (chunks[chunks.length - 1]!.bytes + bytes > 1_750_000) chunks.push({ rows: [], bytes: 2 })
      const chunk = chunks[chunks.length - 1]!
      chunk.rows.push(row)
      chunk.bytes += bytes
    }
    // 各chunkは照合・接続・証跡の3文。同じbatch内で33文以下に収める。
    if (chunks.length > 10) return this.tooLarge()
    const payloads = chunks.map((chunk) => `[${chunk.rows.join(",")}]`)
    if (
      payloads.reduce((total, payload) => total + new TextEncoder().encode(payload).length, 0) >
      EMPLOYEE_RESOURCE_ADOPTION_BATCH_MAX_BYTES
    )
      return this.tooLarge()
    return payloads
  }

  private prepareRevisions(
    command: EmployeeResourceAdoptionBatchEntity,
    fingerprint: string,
  ): ReadonlyArray<D1PreparedStatement> {
    const statements: D1PreparedStatement[] = []
    for (const index of Array.from({ length: command.revisionCount }, (_, offset) => offset)) {
      const expectedRevision = command.props.expectedRevision + index
      if (index > 0)
        statements.push(
          toD1Statement(
            this.c.env.DB,
            journalChanges.recordAdoptionReceipt({
              commandId: `employee-adoption-batch-part:${fingerprint}:${index}`,
              fingerprint,
              expectedRevision,
              organizationRevision: expectedRevision + 1,
              recordedAt: command.props.recordedAt,
            }),
          ),
        )
      statements.push(
        toD1Statement(
          this.c.env.DB,
          journalChanges.advanceAdoptionRevision({
            revision: expectedRevision + 1,
            updatedAt: command.props.recordedAt,
            expectedRevision,
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END`,
        ),
      )
    }
    return statements
  }

  private prepareBindings(payload: string): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyWorkforceResourceBindings}
      (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
      SELECT json_extract(binding.value, '$.type'), json_extract(binding.value, '$.id'),
        ${COMPANY_DEFAULT_ORGANIZATION_ID}, json_extract(employee.value, '$.employeeId'),
        json_extract(binding.value, '$.revision'), json_extract(employee.value, '$.lifecycleRevision'),
        json_extract(employee.value, '$.termination.actionId')
      FROM json_each(${payload}) AS employee, json_each(employee.value, '$.bindings') AS binding
      ORDER BY json_extract(binding.value, '$.type'), json_extract(binding.value, '$.id')`,
    )
  }

  private prepareReceipts(payload: string): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyEmployeeResourceAdoptions}
      (command_id, employee_id, fingerprint, actor_account_id, reason, expected_revision, organization_revision,
       observed_on, snapshot_digest, source_json, recorded_at)
      SELECT json_extract(value, '$.commandId'), json_extract(value, '$.employeeId'),
        json_extract(value, '$.fingerprint'), json_extract(value, '$.actorAccountId'),
        json_extract(value, '$.reason'), json_extract(value, '$.expectedRevision'),
        json_extract(value, '$.organizationRevision'), json_extract(value, '$.observedOn'),
        json_extract(value, '$.snapshotDigest'), json_extract(value, '$.sourceJson'),
        json_extract(value, '$.recordedAt') FROM json_each(${payload})`,
    )
  }

  private async replay(
    command: EmployeeResourceAdoptionBatchEntity,
    fingerprint: string,
  ): Promise<EmployeeResourceAdoptionBatchResult | CompanyConflictError | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT fingerprint, organization_revision FROM company_command_receipts
      WHERE organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID} AND command_id = ${`employee-adoption-batch:${command.props.commandId}`}`,
    ).first()
    if (row === null) return null
    const receipt = z
      .object({ fingerprint: z.string(), organization_revision: z.number().int().positive() })
      .parse(row)
    if (
      receipt.fingerprint !== fingerprint ||
      receipt.organization_revision !== command.props.expectedRevision + 1
    )
      return this.conflict()
    return {
      employeeIds: command.props.employees.map((employee) => employee.employeeId),
      organizationRevision: command.props.expectedRevision + command.revisionCount,
      replayed: true,
    }
  }

  private conflict(): CompanyConflictError {
    return new CompanyConflictError(
      "接続対象または依頼が変更されています。再確認してください",
      "employee_resource_adoption_conflict",
    )
  }
  private tooLarge(): CompanyValidationError {
    return new CompanyValidationError(
      "一括接続の確認履歴が大きすぎます",
      "employee_resource_adoption_batch_too_large",
    )
  }
  private unavailable(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "一括接続を保存できませんでした",
      "employee_resource_adoption_batch_unavailable",
      { cause },
    )
  }
}
