import { z } from "zod"
import { contactRules } from "@open-base/core/external/contact/lib/contact-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import type { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

const id = z.uuid().lowercase()
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: date,
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: z.string().trim().min(1).max(200).nullable(),
  }),
})

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。 */
const recordSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    owner: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: id }),
      z.strictObject({ type: z.literal("affiliation"), affiliation_id: id }),
      z.strictObject({ type: z.literal("organization"), organization_id: id }),
      z.strictObject({ type: z.literal("department"), organization_id: id, department_id: id }),
    ]),
    channel: z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("email"), address: z.email().max(254) }),
      z.strictObject({ type: z.literal("phone"), number: z.string().trim().min(1).max(50) }),
      z.strictObject({
        type: z.literal("address"),
        country: z
          .string()
          .regex(/^[A-Z]{2}$/)
          .nullable(),
        postal_code: z.string().trim().min(1).max(20).nullable(),
        lines: z.array(z.string().trim().min(1).max(200)).min(1).max(4),
      }),
    ]),
    purpose: z.enum(["general", "work", "billing", "shipping"]),
    valid_from: date.nullable(),
    valid_until: date.nullable(),
    marketing_email: z
      .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
      .nullable(),
    status: z.enum(["active", "voided"]),
    /** 理由。省ける。書いたときは版に残す。 */
    reason: z.string().trim().min(1).max(3000).optional(),
  })
  .refine(contactRules.isConsistentContact, "inconsistent contact")

type ContactRecord = z.infer<typeof recordSchema>

const storage = { table: contacts, target: "contact" }
const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

type ContactQuery = CatalogQuery & Readonly<{ owner?: ContactRecord["owner"] }>

/** 持ち主の種類と識別子で絞る条件。部署は組織と部署の両方で照合する。 */
function ownedBy(owner: ContactRecord["owner"]): SQL {
  const at = (path: string) => sql`json_extract(current.snapshot_json, ${path})`
  const type = sql`${at("$.owner.type")} = ${owner.type}`
  switch (owner.type) {
    case "person":
      return sql`${type} AND ${at("$.owner.person_id")} = ${owner.person_id}`
    case "affiliation":
      return sql`${type} AND ${at("$.owner.affiliation_id")} = ${owner.affiliation_id}`
    case "organization":
      return sql`${type} AND ${at("$.owner.organization_id")} = ${owner.organization_id}`
    case "department":
      return sql`${type} AND ${at("$.owner.organization_id")} = ${owner.organization_id} AND ${at("$.owner.department_id")} = ${owner.department_id}`
  }
}

export class ContactRepository {
  constructor(private readonly c: Context) {}

  /**
   * 連絡先の版を一覧する。持ち主で絞り、検索語はメールアドレスと電話番号に一致させる。読んだ識別子と版だけを監査に
   * 残し、アドレス、番号、検索語は残さない。
   */
  list(query: ContactQuery) {
    const owner = query.owner
    const page = omitKeys(query, ["owner"])

    return this.c.var.revisions.read<ContactRecord>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.channel.address'), json_extract(current.snapshot_json, '$.channel.number'), '')), lower(${search})) > 0`,
        scope: owner ? ownedBy(owner) : undefined,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(contacts, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(contact: ContactEntity, key: string) {
    const command = {
      id: contact.id,
      expected_revision: contact.baseRevision,
      owner: contact.owner,
      channel: contact.channel,
      purpose: contact.purpose,
      valid_from: contact.validFrom,
      valid_until: contact.validUntil,
      marketing_email: contact.marketingEmail,
      status: contact.status,
      reason: contact.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
    })
  }

  /**
   * 連絡先を全ての版ごと消し、消したことを同じバッチで監査に残す。宣伝のメールの同意か拒否を記録した連絡先は trigger が
   * 拒否し、請求書と問い合わせからの参照はユースケースが先に確かめる。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }
}
