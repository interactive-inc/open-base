import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した版のJSONの形。`expected_revision` は一つ前の版の番号を表す。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  aliases: z.array(z.string()).default([]),
  subject: z.strictObject({ type: z.enum(["organization", "person"]), id: z.string() }),
  status: z.enum(["active", "inactive"]),
  party_type: z.enum(["organization", "individual"]).optional(),
  relationships: z
    .array(
      z.strictObject({
        role: z.enum(["customer", "supplier", "partner"]),
        starts_on: z.string().nullable(),
        ends_on: z.string().nullable(),
      }),
    )
    .optional(),
  owner_employee_id: z.string().nullable().optional(),
  reason: z.string().optional(),
})

const storage = { table: counterparties, target: "customer" }

export class CustomerRepository {
  constructor(private readonly c: Context) {}

  /** `owner_employee_id` を渡すと、その従業員が担当の取引先だけを返す。 */
  list(query: CatalogQuery & { owner_employee_id?: string }) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        scope:
          query.owner_employee_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json, '$.owner_employee_id') = ${query.owner_employee_id}`,
        predicate: (search) =>
          sql`EXISTS (SELECT 1 FROM json_each(snapshot_json, '$.aliases') alias WHERE instr(lower(alias.value), lower(${search})) > 0)`,
      },
      query,
    )
  }

  /**
   * 同じ冪等キーで記録した版と、最新の版を読む。主体を指す前の版（`0046_external_affiliations_contacts.sql` より前の版）は
   * 今の命令の形に合わないので、無いものとして扱う。最新の版は移行で主体を持つ。
   */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(counterparties, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay.snapshot_json) : null,
      latest: loaded.current ? this.restore(loaded.current.snapshot_json) : null,
    }
  }

  /** 別の取引先が同じ組織か人物を指しているか。主体は最初の版から変えないので、どの版でも照合できる。 */
  async isSubjectTaken(id: string, subjectId: string) {
    const result = (
      await this.c.env.DB.batch<{ taken: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT EXISTS (SELECT 1 FROM ${counterparties} WHERE record_id != ${id} AND json_extract(snapshot_json, '$.subject.id') = ${subjectId}) AS taken`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.taken === 1
  }

  save(entity: CustomerEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(entity), key })
  }

  /** 取引先を全ての版ごと消し、消したことを同じバッチで監査に残す。他の業務からの参照はユースケースが先に確かめる。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private toRow(entity: CustomerEntity): z.infer<typeof rowSchema> {
    return {
      id: entity.id,
      expected_revision: entity.version.expected_revision,
      name: entity.version.name,
      aliases: entity.version.aliases,
      subject: entity.version.subject,
      status: entity.version.status,
      party_type: entity.version.party_type,
      relationships: entity.version.relationships,
      owner_employee_id: entity.version.owner_employee_id,
      reason: entity.version.reason,
    }
  }

  private restore(json: string) {
    const row = rowSchema.safeParse(JSON.parse(json))

    return row.success ? new CustomerEntity({ version: new CustomerChangeValue(row.data) }) : null
  }
}
