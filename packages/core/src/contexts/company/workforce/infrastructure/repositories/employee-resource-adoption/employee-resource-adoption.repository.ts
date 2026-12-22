import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyEmployeeResourceAdoptions,
  companyWorkforceResourceBindings,
} from "@open-base/core/database/schema/company/workforce/resource-bindings"
import { sql } from "drizzle-orm"
import { journalChanges } from "@open-base/core/database/statements/company/revision/journal-changes"
import { OpenCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import type { EmployeeResourceAdoptionSnapshotValue } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-snapshot.value"
import type { EmployeeResourceAdoptionEntity } from "@open-base/core/company/workforce/domain/entities/employee-resource-adoption.entity"
import {
  CompanyConflictError,
  CompanyNotFoundError,
  CompanyUnavailableError,
  CompanyValidationError,
  type CompanyOperationError,
} from "@open-base/core/company/kernel/domain/errors"
import { EmployeeResourceAdoptionSnapshotAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee-resource-adoption/employee-resource-adoption-snapshot.adapter"
import { ResolveCompanyBusinessDateService } from "@open-base/core/company/workforce/domain/services/resolve-company-business-date.service"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import { z } from "zod"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"

type EmployeeResourceAdoptionResult = Readonly<{
  employeeId: string
  organizationRevision: number
  replayed: boolean
}>
const receiptSchema = z.object({
  fingerprint: z.string(),
  employee_id: z.string(),
  organization_revision: z.number().int().positive(),
})

/** 元の台帳を変更せず、確認履歴・接続・移行証跡を一つのtransactionで保存する。 */
export class EmployeeResourceAdoptionRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async adopt(
    command: EmployeeResourceAdoptionEntity,
  ): Promise<EmployeeResourceAdoptionResult | CompanyOperationError> {
    const canonical = CanonicalSystemJsonValue.create({
      reason: command.reason,
      commandId: command.commandId,
      employeeId: command.employeeId,
      expectedRevision: command.expectedRevision,
      snapshotDigest: command.snapshotDigest,
      observedOn: command.observedOn,
      ...(command.reuseExistingHistory === undefined
        ? {}
        : { reuseExistingHistory: command.reuseExistingHistory }),
      actorAccountId: command.actorAccountId,
      recordedAt: null,
      resources: command.resources.map((resource) => ({
        organizationId: resource.organizationId,
        type: resource.type,
        id: resource.id,
        revision: resource.revision,
        state: resource.state,
        effectiveFrom: resource.effectiveFrom,
        effectiveTo: resource.effectiveTo,
        attributes: resource.attributes,
      })),
    })

    if (canonical instanceof Error) {
      return this.unavailable(canonical)
    }

    if (new TextEncoder().encode(canonical.toString()).length > 750_000) {
      return new CompanyValidationError(
        "確認履歴が大きすぎます",
        "employee_resource_adoption_too_large",
      )
    }

    const digest = await ProposalDigestValue.create(canonical)

    if (digest instanceof Error) {
      return this.unavailable(digest)
    }

    const fingerprint = digest.toString()
    const snapshots = new EmployeeResourceAdoptionSnapshotAdapter(this.c)

    try {
      const replay = await this.replay(command.commandId, fingerprint)

      if (replay !== null) {
        return replay
      }

      const today = new ResolveCompanyBusinessDateService().resolve({
        now: new Date(command.recordedAt).toISOString(),
        timeZone: this.c.env.COMPANY_TIME_ZONE,
      })

      if (today instanceof Error) {
        return this.unavailable(today)
      }

      if (today !== command.observedOn) {
        return this.conflict()
      }

      const snapshot = await snapshots.find(command.employeeId)

      if (snapshot instanceof Error) {
        return this.unavailable(snapshot)
      }

      if (snapshot === null) {
        return new CompanyNotFoundError("従業員が見つかりません", "employee_not_found")
      }

      const validation = command.validate(snapshot)

      if (validation !== null) {
        return validation
      }

      if (command.reuseExistingHistory) {
        return await this.connectExisting(command, snapshot, fingerprint)
      }

      if (await this.hasResources(command)) {
        return this.conflict()
      }

      const changes = command.toChanges()

      if (changes instanceof Error) {
        return this.unavailable(changes)
      }

      const statements: D1PreparedStatement[] = [snapshots.prepareGuard(snapshot)]
      const journal = new OpenCompanyResourceJournal(this.c)

      for (const entry of changes.entries()) {
        const prepared = await journal.prepare(entry[1])

        if (prepared instanceof Error) {
          return this.unavailable(prepared)
        }

        statements.push(...prepared.statements)

        if (entry[0] === changes.length - 1) {
          statements.push(...this.prepareBindings(command, snapshot))
        }

        statements.push(prepared.commit)
      }

      const organizationRevision = command.expectedRevision + changes.length

      statements.push(this.prepareReceipt({ command, snapshot, fingerprint, organizationRevision }))
      await this.c.env.DB.batch(statements)

      return { employeeId: command.employeeId, organizationRevision, replayed: false }
    } catch (cause) {
      try {
        const replay = await this.replay(command.commandId, fingerprint)

        if (replay !== null) {
          return replay
        }

        const current = await snapshots.find(command.employeeId)

        if (
          current === null ||
          (!(current instanceof Error) && current.digest !== command.snapshotDigest) ||
          (!command.reuseExistingHistory && (await this.hasResources(command)))
        ) {
          return this.conflict()
        }
      } catch {
        return this.unavailable(cause)
      }

      return this.unavailable(cause)
    }
  }

  private async connectExisting(
    command: EmployeeResourceAdoptionEntity,
    snapshot: EmployeeResourceAdoptionSnapshotValue,
    fingerprint: string,
  ): Promise<EmployeeResourceAdoptionResult> {
    const organizationRevision = command.expectedRevision + 1

    await this.c.env.DB.batch([
      new EmployeeResourceAdoptionSnapshotAdapter(this.c).prepareGuard(snapshot),
      toD1Statement(
        this.c.env.DB,
        journalChanges.recordAdoptionReceipt({
          commandId: `employee-connection:${fingerprint}`,
          fingerprint,
          expectedRevision: command.expectedRevision,
          organizationRevision,
          recordedAt: command.recordedAt,
        }),
      ),
      ...this.prepareBindings(command, snapshot),
      toD1Statement(
        this.c.env.DB,
        journalChanges.advanceAdoptionRevision({
          revision: organizationRevision,
          updatedAt: command.recordedAt,
          expectedRevision: command.expectedRevision,
        }),
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END`,
      ),
      this.prepareReceipt({ command, snapshot, fingerprint, organizationRevision }),
    ])

    return { employeeId: command.employeeId, organizationRevision, replayed: false }
  }

  private prepareBindings(
    command: EmployeeResourceAdoptionEntity,
    snapshot: EmployeeResourceAdoptionSnapshotValue,
  ): ReadonlyArray<D1PreparedStatement> {
    return command.resources
      .filter(
        (resource) =>
          resource.type !== "person" &&
          !command.resources.some(
            (newer) =>
              newer.type === resource.type &&
              newer.id === resource.id &&
              newer.revision > resource.revision,
          ),
      )
      .map((resource) =>
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${companyWorkforceResourceBindings}
      (resource_type, resource_id, organization_id, employee_id, resource_revision, lifecycle_revision, last_action_id)
      VALUES (${resource.type}, ${resource.id}, ${COMPANY_DEFAULT_ORGANIZATION_ID}, ${command.employeeId}, ${resource.revision}, ${snapshot.value.lifecycleRevision}, NULL)`,
        ),
      )
  }

  private prepareReceipt(
    props: Readonly<{
      command: EmployeeResourceAdoptionEntity
      snapshot: EmployeeResourceAdoptionSnapshotValue
      fingerprint: string
      organizationRevision: number
    }>,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyEmployeeResourceAdoptions}
      (command_id, employee_id, fingerprint, actor_account_id, reason, expected_revision, organization_revision,
       observed_on, snapshot_digest, source_json, recorded_at)
      VALUES (${props.command.commandId}, ${props.command.employeeId}, ${props.fingerprint}, ${props.command.actorAccountId}, ${props.command.reason}, ${props.command.expectedRevision}, ${props.organizationRevision}, ${props.command.observedOn}, ${props.snapshot.digest}, ${props.snapshot.sourceJson}, ${props.command.recordedAt})`,
    )
  }

  private async replay(
    commandId: string,
    fingerprint: string,
  ): Promise<EmployeeResourceAdoptionResult | CompanyConflictError | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT fingerprint, employee_id, organization_revision
      FROM ${companyEmployeeResourceAdoptions} WHERE command_id = ${commandId}`,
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

  private async hasResources(command: EmployeeResourceAdoptionEntity): Promise<boolean> {
    const keys = command.resources
      .filter((resource) => resource.revision === 1)
      .map((resource) => ({ type: resource.type, id: resource.id }))

    return (
      (await toD1Statement(
        this.c.env.DB,
        sql`SELECT 1 AS present FROM company_resource_heads AS head
      JOIN json_each(${JSON.stringify(keys)}) AS requested ON head.resource_type = json_extract(requested.value, '$.type')
        AND head.resource_id = json_extract(requested.value, '$.id')
      WHERE head.organization_id = ${COMPANY_DEFAULT_ORGANIZATION_ID} LIMIT 1`,
      ).first()) !== null
    )
  }

  private conflict(): CompanyConflictError {
    return new CompanyConflictError(
      "移行対象または依頼が変更されています。再確認してください",
      "employee_resource_adoption_conflict",
    )
  }
  private unavailable(cause: unknown): CompanyUnavailableError {
    return new CompanyUnavailableError(
      "移行を保存できませんでした",
      "employee_resource_adoption_unavailable",
      { cause },
    )
  }
}
