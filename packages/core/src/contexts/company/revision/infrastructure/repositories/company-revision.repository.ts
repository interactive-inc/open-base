import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  companyCommandReceipts,
  companyOrganizations,
  companyResourceHeads,
} from "@open-base/core/database/schema/company/revision"
import { CompanyResourceJournal } from "@open-base/core/company/revision/interface/operations/company-resource-journal"
import type { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import { CompanyRevisionEntity } from "@open-base/core/company/revision/domain/entities/company-revision.entity"

type CompanyCommandReceiptRow = Readonly<{
  fingerprint: string
  organization_revision: number
}>

/** 台帳の側の文。会社の版を進める文は、ほかの文が全て通った後に置く。 */
type RevisionJournal = Readonly<{
  fingerprint: string
  statements: ReadonlyArray<D1PreparedStatement>
  commit: D1PreparedStatement
}>

/** 会社の版と同じバッチで書く文を準備する部品。 */
type RevisionProjection = Readonly<{
  prepare: (
    change: CompanyChangeValue,
    fingerprint: string,
  ) => Promise<
    | readonly D1PreparedStatement[]
    | Error
    | Extract<CompanyResourceWriteResult, { kind: "conflict" | "invalid" | "unavailable" }>
  >
}>

/**
 * 会社の台帳へ一つの変更を足す。主体の資格を確かめ直す文（`access.guards`）を先頭に、監査の文を最後に並べて、
 * 一つのバッチで保存する。資格の確かめが断れば何も残らず、理由は `unavailable` の `cause` に残る。
 */
export class CompanyRevisionRepository {
  constructor(private readonly c: Context) {}

  async save(
    projection: RevisionProjection,
    entry: CompanyRevisionEntity,
  ): Promise<CompanyResourceWriteResult> {
    if (!CompanyRevisionEntity.isValid(entry)) {
      return { kind: "invalid", error: new CompanyResourceValidationError("invalid_change") }
    }

    const journal = await new CompanyResourceJournal(this.c).prepare(entry.change)

    if (journal instanceof Error) {
      return { kind: "unavailable", cause: journal }
    }

    const replay = await this.replay(entry, journal.fingerprint)

    if (replay) {
      return replay
    }

    const written = await this.commit(projection, entry, journal).catch(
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
    projection: RevisionProjection,
    entry: CompanyRevisionEntity,
    journal: RevisionJournal,
  ): Promise<CompanyResourceWriteResult> {
    const organizationRevision = entry.revision
    const actualRevision = await this.readOrganizationRevision(entry.organizationId)

    if (actualRevision !== entry.change.expectedRevision) {
      return { kind: "conflict", actualRevision }
    }

    const resourceConflict = await this.findResourceConflict(entry)

    if (resourceConflict !== null) {
      return resourceConflict
    }

    const projected = await projection.prepare(entry.change, journal.fingerprint)

    if (projected instanceof Error || "kind" in projected) {
      const concurrentRevision = await this.readOrganizationRevision(entry.organizationId)

      if (concurrentRevision !== entry.change.expectedRevision) {
        return { kind: "conflict", actualRevision: concurrentRevision }
      }

      if (projected instanceof CompanyResourceValidationError) {
        return { kind: "invalid", error: projected }
      }

      if (projected instanceof Error) {
        return { kind: "unavailable", cause: projected }
      }

      return projected
    }

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        ...journal.statements,
        ...projected,
        journal.commit,
        ...new CompanyResourceJournal(this.c).audit(entry.change),
      ])

      return { kind: "applied", organizationRevision, replayed: false }
    } catch (cause) {
      const concurrentRevision = await this.readOrganizationRevision(entry.organizationId)

      if (concurrentRevision !== entry.change.expectedRevision) {
        return { kind: "conflict", actualRevision: concurrentRevision }
      }

      const concurrentResourceConflict = await this.findResourceConflict(entry)

      if (concurrentResourceConflict !== null) {
        return concurrentResourceConflict
      }

      if (cause instanceof Error && cause.message.includes("organization revision conflict")) {
        return { kind: "conflict", actualRevision: concurrentRevision }
      }

      if (
        cause instanceof Error &&
        cause.message.includes("company_active_person_external_account_uniq")
      ) {
        return {
          kind: "invalid",
          error: new CompanyResourceValidationError("external_account_in_use"),
        }
      }

      if (this.isWorkforceConstraintFailure(cause)) {
        return { kind: "invalid", error: new CompanyResourceValidationError("invalid_resource") }
      }

      return { kind: "unavailable", cause }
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
    ).all<{ type: string; id: string; revision: number }>()

    return entry.conflict(heads.results)
  }
}
