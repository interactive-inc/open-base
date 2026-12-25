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
import {
  CompanyConflictError,
  CompanyResourceValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyResourceWriteResult } from "@open-base/core/company/revision/domain/values/company-resource-write-result.value"
import { CompanyRevisionEntity } from "@open-base/core/company/revision/domain/entities/company-revision.entity"

/** 一意の索引、Accountとの対応の確かめ、公開していない期間を守る期間の表の trigger が返す文。 */
const databaseRefusals =
  /UNIQUE constraint failed|company account link|company personnel reporting|company root period|employment change would|organization (?:assignment|responsibility|root|unit) /

type CompanyCommandReceiptRow = Readonly<{
  fingerprint: string
  organization_revision: number
}>

/** 会社の版と同じバッチで書く文を準備する部品。 */
type RevisionProjection = Readonly<{
  prepare: (
    change: CompanyChangeValue,
    fingerprint: string,
  ) => Promise<ReadonlyArray<D1PreparedStatement> | Error>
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

    const fingerprint = await new CompanyResourceJournal(this.c).fingerprint(entry.change)

    if (fingerprint instanceof Error) {
      return { kind: "unavailable", cause: fingerprint }
    }

    const replay = await this.replay(entry, fingerprint)

    if (replay) {
      return replay
    }

    const written = await this.commit(projection, entry).catch(
      (cause: unknown): CompanyResourceWriteResult => ({ kind: "unavailable", cause }),
    )

    if (written.kind === "applied") {
      return written
    }

    // 並行した同じコマンドが先に確定していた場合に限り、その確定結果を返す。
    return (await this.replay(entry, fingerprint)) ?? written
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
  ): Promise<CompanyResourceWriteResult> {
    const actualRevision = await this.readOrganizationRevision(entry.organizationId)

    if (actualRevision !== entry.change.expectedRevision) {
      return { kind: "conflict", actualRevision }
    }

    const resourceConflict = await this.findResourceConflict(entry)

    if (resourceConflict !== null) {
      return resourceConflict
    }

    const journal = await new CompanyResourceJournal(this.c).prepare(entry.change)

    if (journal instanceof Error) {
      return this.refused(entry, journal)
    }

    const projected = await projection.prepare(entry.change, journal.fingerprint)

    if (projected instanceof Error) {
      return this.refused(entry, projected)
    }

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        ...journal.statements,
        ...projected,
        journal.commit,
        ...new CompanyResourceJournal(this.c).audit(entry.change),
      ])

      return { kind: "applied", organizationRevision: entry.revision, replayed: false }
    } catch (cause) {
      return this.refused(entry, this.databaseRefusal(cause) ?? cause)
    }
  }

  /** 準備か保存が断られた理由。その間に会社の版が進んでいれば、断られた理由ではなく競合として返す。 */
  private async refused(
    entry: CompanyRevisionEntity,
    cause: unknown,
  ): Promise<CompanyResourceWriteResult> {
    const actualRevision = await this.readOrganizationRevision(entry.organizationId)

    if (actualRevision !== entry.change.expectedRevision || cause instanceof CompanyConflictError) {
      return { kind: "conflict", actualRevision }
    }

    return cause instanceof CompanyResourceValidationError
      ? { kind: "invalid", error: cause }
      : { kind: "unavailable", cause }
  }

  /** 決まりに合わないとして、DBが断った理由。 */
  private databaseRefusal(cause: unknown): CompanyResourceValidationError | null {
    if (!(cause instanceof Error)) {
      return null
    }

    if (cause.message.includes("company_active_person_external_account_uniq")) {
      return new CompanyResourceValidationError("external_account_in_use")
    }

    return databaseRefusals.test(cause.message)
      ? new CompanyResourceValidationError("invalid_resource")
      : this.databaseRefusal(cause.cause)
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
