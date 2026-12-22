import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty/counterparties"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import type { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const storage = { table: counterparties, target: "customer" }

/** 別の取引先が同じ組織か人物を指しているか。主体は最初の版から変えないので、どの版でも照合できる。 */
const subjectTaken = (id: string, subjectId: string) =>
  sql`EXISTS (SELECT 1 FROM ${counterparties} WHERE record_id != ${id} AND json_extract(snapshot_json, '$.subject.id') = ${subjectId})`

export class CustomerRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<CustomerChangeValue>(
      {
        ...storage,
        predicate: (search) =>
          sql`EXISTS (SELECT 1 FROM json_each(snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0)`,
      },
      query,
    )
  }

  /**
   * 指定した版を読む。主体を指す前の版（`0046_external_affiliations_contacts.sql` より前の版）は今の命令の形に
   * 合わないので、無いものとして扱う。最新の版は移行で主体を持つので、版の競合として断る。
   */
  load(id: string, revision: number) {
    return this.c.var.revisions.snapshot(counterparties, { id, revision }, (value) => {
      const parsed = CustomerChangeValue.schema.safeParse(value)

      return parsed.success ? parsed.data : null
    })
  }

  /** 別の取引先が同じ組織か人物を指しているか。 */
  async isSubjectTaken(id: string, subjectId: string) {
    const result = (
      await this.c.env.DB.batch<{ taken: number }>([
        toD1Statement(this.c.env.DB, sql`SELECT ${subjectTaken(id, subjectId)} AS taken`),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.taken === 1
  }

  /** 別の取引先が同じ組織か人物を指していないことを、保存と同じバッチで確かめる文。 */
  requireSubjectFree(id: string, subjectId: string) {
    return batchGuard(this.c.env.DB, sql`NOT ${subjectTaken(id, subjectId)}`)
  }

  save(entity: CustomerEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: entity.id,
      expected_revision: entity.baseRevision,
      name: entity.name,
      aliases: entity.aliases,
      subject: entity.subject,
      status: entity.status,
      party_type: entity.partyType,
      relationships: entity.relationships,
      reason: entity.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }

  /** 取引先を全ての版ごと消し、消したことを同じバッチで監査に残す。他の業務からの参照は `references` で確かめる。 */
  delete(command: RevisionToDelete, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references,
    })
  }
}
