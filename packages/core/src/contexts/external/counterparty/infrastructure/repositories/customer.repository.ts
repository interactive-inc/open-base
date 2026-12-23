import { z } from "zod"
import { customerRules } from "@open-base/core/external/counterparty/lib/customer-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { counterpartyCatalogRevisions as counterparties } from "@open-base/core/database/schema/external/counterparty"
import type { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const name = z.string().trim().min(1).max(200)

/** 自社から見た取引の役割と、その期間。 */
const relationship = z
  .strictObject({
    role: z.enum(["customer", "supplier", "partner"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
  })
  .refine(customerRules.isOrderedRelationship, "invalid relationship dates")

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const recordSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name,
    aliases: z.array(name).max(20).default([]),
    party_type: z.enum(["organization", "individual"]).optional(),
    subject: z.strictObject({
      type: z.enum(["organization", "person"]),
      id: z.uuid().lowercase(),
    }),
    relationships: z
      .array(relationship)
      .min(1)
      .max(100)
      .refine(customerRules.hasSeparateRelationships, "overlapping relationship periods")
      .optional(),
    status: z.enum(["active", "inactive"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(customerRules.isSubjectOfPartyType, "subject does not match party type")

type CustomerRecord = z.infer<typeof recordSchema>

const storage = { table: counterparties, target: "customer" }

/** 別の取引先が同じ組織か人物を指しているか。主体は最初の版から変えないので、どの版でも照合できる。 */
const subjectTaken = (id: string, subjectId: string) =>
  sql`EXISTS (SELECT 1 FROM ${counterparties} WHERE record_id != ${id} AND json_extract(snapshot_json, '$.subject.id') = ${subjectId})`

export class CustomerRepository {
  constructor(private readonly c: Context) {}

  list(query: CatalogQuery) {
    return this.c.var.revisions.read<CustomerRecord>(
      {
        ...storage,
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

  save(entity: CustomerEntity, key: string) {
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
    })
  }

  /** 取引先を全ての版ごと消し、消したことを同じバッチで監査に残す。他の業務からの参照はユースケースが先に確かめる。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private restore(json: string) {
    const parsed = recordSchema.safeParse(JSON.parse(json))

    return parsed.success ? parsed.data : null
  }
}
