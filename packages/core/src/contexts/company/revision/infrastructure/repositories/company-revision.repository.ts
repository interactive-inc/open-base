import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyCommandReceipts,
  companyOrganizations,
  companyResourceHeads,
} from "@open-base/core/database/schema/company/revision/journal"
import { OpenCompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/open-company-resource-journal"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { type PreparedCompanyResourceJournal } from "@open-base/core/company/revision/infrastructure/adapters/core/company-resource-journal.adapter"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import {
  CompanyRevisionEntity,
  type ResourceHead,
} from "@open-base/core/company/revision/domain/entities/company-revision.entity"

type CompanyCommandReceiptRow = Readonly<{
  fingerprint: string
  organization_revision: number
}>

type RevisionStorage = Readonly<{
  writeGuard?: Readonly<{
    prepare: (change: CompanyChangeValue) => ReadonlyArray<D1PreparedStatement>
    readFailure: (cause: unknown) => Error | null
  }>
  atomicStatements?: ReadonlyArray<D1PreparedStatement>
  /** 同じcommandIdの再送で、Company外の同一batch書込も一致させる。 */
  atomicPayload?: unknown
}>

type RevisionOptions = RevisionStorage &
  Readonly<{
    prepareProjection: (
      change: CompanyChangeValue,
      fingerprint: string,
    ) => Promise<
      | readonly D1PreparedStatement[]
      | Error
      | Extract<CompanyResourceWriteResult, { kind: "conflict" | "invalid" | "unavailable" }>
    >
  }>

export class CompanyRevisionRepository {
  constructor(private readonly c: Context) {}

  async save(
    options: RevisionOptions,
    entry: CompanyRevisionEntity,
  ): Promise<CompanyResourceWriteResult> {
    if (!CompanyRevisionEntity.isValid(entry)) {
      return { kind: "invalid", error: new CompanyResourceValidationError("invalid_change") }
    }

    const change = entry.change

    if ((options.atomicStatements?.length ?? 0) > 0 && options.atomicPayload === undefined) {
      return { kind: "unavailable", cause: new Error("Atomic statements require a payload") }
    }

    const journal = await new OpenCompanyResourceJournal(this.c).prepare(
      change,
      options.atomicPayload,
    )

    if (journal instanceof Error) {
      return { kind: "unavailable", cause: journal }
    }

    const replay = await this.replay(entry, journal.fingerprint)

    if (replay) {
      return replay
    }

    const written = await this.commit(options, entry, journal).catch(
      (cause: unknown): CompanyResourceWriteResult => ({ kind: "unavailable", cause }),
    )

    if (written.kind === "applied") {
      return written
    }

    // 並行した同じコマンドが先に確定していた場合に限り、その確定結果を返す。
    return (await this.replay(entry, journal.fingerprint)) ?? written
  }

  private async replay(
    entry: CompanyRevisionEntity,
    fingerprint: string,
  ): Promise<CompanyResourceWriteResult | null> {
    const receipt = await this.readCommandReceipt(entry.organizationId, entry.commandId)

    if (!receipt) {
      return null
    }

    return receipt.fingerprint === fingerprint
      ? { kind: "applied", organizationRevision: receipt.organization_revision, replayed: true }
      : { kind: "command_conflict" }
  }

  private async commit(
    options: RevisionOptions,
    entry: CompanyRevisionEntity,
    journal: PreparedCompanyResourceJournal,
  ): Promise<CompanyResourceWriteResult> {
    const change = entry.change
    const organizationId = entry.organizationId
    const organizationRevision = entry.revision
    const actualRevision = await this.readOrganizationRevision(organizationId)

    if (actualRevision !== change.expectedRevision) {
      return { kind: "conflict", actualRevision }
    }

    const resourceConflict = await this.findResourceConflict(entry)

    if (resourceConflict !== null) {
      return resourceConflict
    }

    const projection = await options.prepareProjection(change, journal.fingerprint)

    if (projection instanceof Error || "kind" in projection) {
      const concurrentRevision = await this.readOrganizationRevision(organizationId)

      if (concurrentRevision !== change.expectedRevision) {
        return { kind: "conflict", actualRevision: concurrentRevision }
      }

      if (projection instanceof CompanyResourceValidationError) {
        return { kind: "invalid", error: projection }
      }

      if (projection instanceof Error) {
        return { kind: "unavailable", cause: projection }
      }

      return projection
    }

    const statements = [
      ...(options.writeGuard?.prepare(change) ?? []),
      ...journal.statements,
      ...projection,
      ...(options.atomicStatements ?? []),
      journal.commit,
    ]

    try {
      await this.c.env.DB.batch(statements)

      return { kind: "applied", organizationRevision, replayed: false }
    } catch (cause) {
      const concurrentRevision = await this.readOrganizationRevision(organizationId)

      if (concurrentRevision !== change.expectedRevision) {
        return { kind: "conflict", actualRevision: concurrentRevision }
      }

      const concurrentResourceConflict = await this.findResourceConflict(entry)

      if (concurrentResourceConflict !== null) {
        return concurrentResourceConflict
      }

      if (cause instanceof Error && cause.message.includes("organization revision conflict")) {
        return { kind: "conflict", actualRevision: concurrentRevision }
      }

      if (this.isWorkforceConstraintFailure(cause)) {
        return { kind: "invalid", error: new CompanyResourceValidationError("invalid_resource") }
      }

      return { kind: "unavailable", cause: options.writeGuard?.readFailure(cause) ?? cause }
    }
  }

  private isWorkforceConstraintFailure(cause: unknown): boolean {
    const visited = new Set<Error>()

    while (cause instanceof Error && !visited.has(cause)) {
      visited.add(cause)

      if (
        cause.message.includes("company_employment_employer_reference_invalid") ||
        cause.message.includes("company_grade_assignment_invalid") ||
        cause.message.includes("company_grade_assignment_owner_changed") ||
        // D1は制約名の後ろに": SQLITE_CONSTRAINT ..."を付けるため、末尾一致にしない。
        /UNIQUE constraint failed: company_resource_heads\.organization_id(?::|$)/.test(
          cause.message,
        ) ||
        /\borganization (?:unit|root|change|resource|assignment|responsibility)\b/.test(
          cause.message,
        ) ||
        /\bemployment change would (?:orphan an organization (?:assignment|responsibility)|leave an assigned employee without manager)\b/.test(
          cause.message,
        ) ||
        /\bcompany personnel reporting (?:owner|assignment)\b/.test(cause.message) ||
        /\bcompany reporting employment\b/.test(cause.message) ||
        /\bcompany account link\b/.test(cause.message) ||
        /\bcompany_governance_organization_reference_invalid\b/.test(cause.message) ||
        /\bcompany_governance_reference_period_not_covered\b/.test(cause.message) ||
        /\bcompany_place_reference_period_not_covered\b/.test(cause.message) ||
        /\bcompany_reporting_reference_period_not_covered\b/.test(cause.message) ||
        /\bcompany_(?:site_legal_entity|workplace_site)_not_found\b/.test(cause.message) ||
        /\bcompany_(?:position_job|organizational_office_reference|office_assignment_reference|authority_scope_reference|responsibility_assignment_reference|collective_body_membership_reference|organizational_authority_scope)_not_found\b/.test(
          cause.message,
        ) ||
        /\bcompany_employment_authority_period_not_covered\b/.test(cause.message) ||
        /\bcompany_officer_[a-z_]+\b/.test(cause.message) ||
        /\bcompany_workforce_(?:reference_not_found|owner_immutable|resource_is_in_use|period_conflict|reference_period_conflict)\b/.test(
          cause.message,
        ) ||
        /UNIQUE constraint failed: company_employees\.(?:id|employee_code)\b|UNIQUE constraint failed: company_employments\.(?:id|employee_id)\b/.test(
          cause.message,
        )
      ) {
        return true
      }

      cause = cause.cause
    }

    return false
  }

  private readCommandReceipt(
    organizationId: string,
    commandId: string,
  ): Promise<CompanyCommandReceiptRow | null> {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT fingerprint, organization_revision FROM ${companyCommandReceipts} WHERE organization_id = ${organizationId} AND command_id = ${commandId}`,
    ).first<CompanyCommandReceiptRow>()
  }

  private async readOrganizationRevision(organizationId: string): Promise<number> {
    return (
      (
        await toD1Statement(
          this.c.env.DB,
          sql`SELECT revision FROM ${companyOrganizations} WHERE id = ${organizationId}`,
        ).first<{ revision: number }>()
      )?.revision ?? 0
    )
  }

  private async findResourceConflict(entry: CompanyRevisionEntity) {
    const keys = entry.change.resources.map((item) => [item.type, item.id])

    const heads = await toD1Statement(
      this.c.env.DB,
      sql`SELECT resource_type AS type, resource_id AS id, revision
    FROM ${companyResourceHeads} WHERE organization_id = ${entry.organizationId}
    AND (resource_type,resource_id) IN (
     SELECT json_extract(value,'$[0]'),json_extract(value,'$[1]') FROM json_each(${JSON.stringify(keys)})
    )`,
    ).all<ResourceHead>()

    return entry.conflict(heads.results)
  }
}
