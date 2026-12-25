import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql, type SQL } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: z.string(),
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: z.string().nullable(),
  }),
})

/**
 * 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。住所の都道府県と市区町村、電話を断られた記録は、
 * それらを分けて持つ前の版には無い。
 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  owner: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: z.string() }),
    z.strictObject({ type: z.literal("affiliation"), affiliation_id: z.string() }),
    z.strictObject({ type: z.literal("organization"), organization_id: z.string() }),
    z.strictObject({
      type: z.literal("department"),
      organization_id: z.string(),
      department_id: z.string(),
    }),
  ]),
  channel: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("email"), address: z.string() }),
    z.strictObject({ type: z.literal("phone"), number: z.string() }),
    z.strictObject({ type: z.literal("fax"), number: z.string() }),
    z.strictObject({
      type: z.literal("address"),
      country: z.string().nullable(),
      postal_code: z.string().nullable(),
      region: z.string().nullable().optional(),
      city: z.string().nullable().optional(),
      lines: z.array(z.string()),
    }),
  ]),
  purpose: z.enum(["general", "work", "billing", "shipping"]),
  valid_from: z.string().nullable(),
  valid_until: z.string().nullable(),
  marketing_email: z
    .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
    .nullable(),
  call_refusal: z.strictObject({ on: z.string(), note: z.string().nullable() }).nullish(),
  status: z.enum(["active", "voided"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().optional(),
})

const storage = { table: contacts, target: "contact" }

type ContactQuery = CatalogQuery &
  Readonly<{ owner?: z.infer<typeof rowSchema>["owner"]; value?: string }>

/**
 * 番号の書き方で違う記号。番号を比べるときに除く。長音は保存しても残り、`‐` と `−` は書き方をそろえずに保存した前の版に
 * 残るので、一緒に除く。索引 `contact_value` の式と同じ並びにする。
 */
const NUMBER_SYMBOLS = [" ", "-", "(", ")", "+", ".", "/", "ー", "‐", "−"]

export class ContactRepository {
  constructor(private readonly c: Context) {}

  /**
   * 連絡先の版を一覧する。持ち主と、メールアドレスか番号の完全一致（`value`）で絞り、検索語はアドレスと番号の一部に一致
   * させる。読んだ識別子と版だけを監査に残し、アドレス、番号、検索語は残さない。
   */
  list(query: ContactQuery) {
    const page = omitKeys(query, ["owner", "value"])

    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.channel.address'), json_extract(current.snapshot_json, '$.channel.number'), '')), lower(${search})) > 0`,
        scope: and(
          query.owner && this.ownedBy(query.owner),
          query.value === undefined ? undefined : this.reaching(query.value),
        ),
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  save(contact: ContactEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(contact),
      key,
    })
  }

  /**
   * 連絡先を全ての版ごと消し、消したことを同じバッチで監査に残す。宣伝のメールの同意か拒否、電話を断られた記録を持つ
   * 連絡先は trigger が拒否し、請求書と問い合わせからの参照はユースケースが先に確かめる。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  /**
   * 持ち主の種類と識別子で絞る条件。部署は組織と部署の両方で照合する。JSON の項目の場所は、束縛した値で渡すと索引が
   * 使われないので、文に直に書く。
   */
  private ownedBy(owner: z.infer<typeof rowSchema>["owner"]): SQL {
    const at = (path: string) => sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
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

  /**
   * メールアドレスか番号が同じ連絡先に絞る条件。アドレスは大文字と小文字を区別せず、番号は記号を除いて比べる。式は索引
   * `contact_value` と同じにする。
   */
  private reaching(value: string): SQL {
    const saved = sql`coalesce(lower(json_extract(current.snapshot_json, '$.channel.address')), ${this.withoutSymbols(sql`json_extract(current.snapshot_json, '$.channel.number')`)})`
    const wanted = ContactChangeValue.plainNumber(value)

    return sql`${saved} IN (lower(${wanted}), ${this.withoutSymbols(sql`${wanted}`)})`
  }

  private withoutSymbols(number: SQL): SQL {
    return NUMBER_SYMBOLS.reduce(
      (rest, symbol) => sql`replace(${rest}, ${sql.raw(`'${symbol}'`)}, '')`,
      number,
    )
  }

  private toRow(contact: ContactEntity): z.infer<typeof rowSchema> {
    return {
      id: contact.id,
      expected_revision: contact.version.expected_revision,
      owner: contact.version.owner,
      channel: contact.version.channel,
      purpose: contact.version.purpose,
      valid_from: contact.version.valid_from,
      valid_until: contact.version.valid_until,
      marketing_email: contact.version.marketing_email,
      call_refusal: contact.version.call_refusal,
      status: contact.version.status,
      reason: contact.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new ContactEntity({
      version: new ContactChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
