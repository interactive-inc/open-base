import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql, type SQL, type SQLWrapper } from "drizzle-orm"
import { contactRevisions as contacts } from "@open-base/core/database/schema/external/contact"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 電話かFAXを断られた日と、相手の言葉。 */
const refusal = z.strictObject({ on: z.string(), note: z.string().nullable() })

/** 宣伝のメールの同意か拒否を最後に受けた日と、その根拠。 */
const marketingEvent = z.strictObject({
  on: z.string(),
  evidence: z.strictObject({
    kind: z.enum(["form", "document", "email", "verbal", "business_card", "other"]),
    reference: z.string().nullable(),
  }),
})

/**
 * 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。住所の都道府県と市区町村、電話とFAXを断られた記録、メールが
 * 届かなかった日は、それらを持つ前の版には無い。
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
  call_refusal: refusal.nullable().default(null),
  fax_refusal: refusal.nullable().default(null),
  undeliverable_on: z.string().nullable().default(null),
  status: z.enum(["active", "voided"]),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().optional(),
})

const storage = { table: contacts, target: "contact" }

/** 電話かFAXを断ったか、宣伝のメールを受け取れない人物を読んだ行。 */
const refusalSchema = z.object({
  id: z.string(),
  refuses_calls: z.number().transform((value) => value === 1),
  refuses_fax: z.number().transform((value) => value === 1),
  cannot_receive_email: z.number().transform((value) => value === 1),
})

type ContactQuery = CatalogQuery &
  Readonly<{
    owner?: z.infer<typeof rowSchema>["owner"]
    value?: string
    applicable?: { on: string; affiliations: SQL }
  }>

/**
 * 番号の書き方で違う記号。番号を比べるときに除く。長音は保存しても残り、`‐` と `−` は書き方をそろえずに保存した前の版に
 * 残るので、一緒に除く。索引 `contact_value` の式と同じ並びにする。
 */
const NUMBER_SYMBOLS = [" ", "-", "(", ")", "+", ".", "/", "ー", "‐", "−"]

export class ContactRepository {
  constructor(private readonly c: Context) {}

  /** 連絡先の版が有効な期間か。本人の所属、拒否、届かなかったかは別に確かめる。 */
  static usableOn(snapshot: SQLWrapper, on: string): SQL {
    return sql`(json_extract(${snapshot}, '$.status') = 'active'
      AND coalesce(json_extract(${snapshot}, '$.valid_from') <= ${on}, 1)
      AND coalesce(json_extract(${snapshot}, '$.valid_until') > ${on}, 1))`
  }

  /**
   * 連絡先の版を一覧する。持ち主と、メールアドレスか番号の完全一致（`value`）で絞り、検索語はアドレスと番号の一部に一致
   * させる。読んだ識別子と版だけを監査に残し、アドレス、番号、検索語は残さない。断られた記録と届かなかった日は、無ければ
   * null で返す。
   */
  async list(query: ContactQuery) {
    const page = omitKeys(query, ["owner", "value", "applicable"])

    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(coalesce(json_extract(current.snapshot_json, '$.channel.address'), json_extract(current.snapshot_json, '$.channel.number'), '')), lower(${search})) > 0`,
        scope: and(
          query.owner && query.applicable
            ? sql`(${this.ownedBy(query.owner)} OR json_extract(current.snapshot_json, '$.owner.affiliation_id') IN (${query.applicable.affiliations})) AND ${ContactRepository.usableOn(sql`current.snapshot_json`, query.applicable.on)}`
            : query.owner && this.ownedBy(query.owner),
          query.value === undefined ? undefined : this.reaching(query.value),
        ),
      },
      page,
    )

    return rows.map((row) => ({
      ...row,
      call_refusal: row.call_refusal ?? null,
      fax_refusal: row.fax_refusal ?? null,
      undeliverable_on: row.undeliverable_on ?? null,
    }))
  }

  /**
   * 人物と所属が持つ番号とアドレスのうち、断られたものがあり、断られていない使えるものが残っていない人物を読む。断られたかは
   * 手段と、番号かアドレスごとに決める。同じ番号かアドレスを持つ全ての連絡先の記録を、持ち主が違うものも数え、宣伝のメールは、
   * 拒否より後の日に改めて同意を受けていれば、断られていないとみなす。電話とFAXが同じ番号でも、断られた手段だけを避ける。メールが
   * 届かなかったアドレスも、断られたのと同じに数える。取り消した連絡先は、断られた記録だけを数える。使えるのは、取り消しておらず、
   * その日に有効で、所属のものなら所属が続いている連絡先に限る。
   */
  async refusals(
    query: Readonly<{
      people: readonly string[]
      affiliations: ReadonlyArray<Readonly<{ id: string; person_id: string; is_current: boolean }>>
      on: string
    }>,
  ) {
    const isLatest = this.isLatest()

    const statement = toD1Statement(
      this.c.env.DB,
      sql`WITH owned AS (
          SELECT person.value AS person_id, 1 AS is_current, current.record_id, current.revision, current.snapshot_json
          FROM json_each(${JSON.stringify(query.people)}) person
          CROSS JOIN ${contacts} current ON ${this.at("$.owner.person_id")} = person.value
          UNION ALL
          SELECT json_extract(affiliation.value, '$.person_id'), json_extract(affiliation.value, '$.is_current'),
            current.record_id, current.revision, current.snapshot_json
          FROM json_each(${JSON.stringify(query.affiliations)}) affiliation
          CROSS JOIN ${contacts} current ON ${this.at("$.owner.affiliation_id")} = json_extract(affiliation.value, '$.id')
        ), reached AS (
          SELECT person_id, ${this.at("$.channel.type")} AS type, ${this.savedValue()} AS value,
            is_current AND ${ContactRepository.usableOn(sql`current.snapshot_json`, query.on)} AS is_usable
          FROM owned current WHERE ${isLatest}
        ), refused AS (
          SELECT wanted.type, wanted.value FROM (SELECT DISTINCT type, value FROM reached) wanted
          CROSS JOIN ${contacts} current ON ${this.savedValue()} = wanted.value
          WHERE ${isLatest}
          GROUP BY wanted.type, wanted.value
          HAVING max(CASE wanted.type WHEN 'phone' THEN ${this.at("$.call_refusal.on")} WHEN 'fax' THEN ${this.at("$.fax_refusal.on")} END) IS NOT NULL
            OR max(CASE WHEN ${this.at("$.status")} = 'active' THEN ${this.at("$.undeliverable_on")} END) IS NOT NULL
            OR max(${this.at("$.marketing_email.refusal.on")}) >= coalesce(
              max(CASE WHEN ${ContactRepository.usableOn(sql`current.snapshot_json`, query.on)}
                AND ${this.at("$.marketing_email.consent.on")} <= ${query.on}
                THEN ${this.at("$.marketing_email.consent.on")} END), '')
        ), judged AS (
          SELECT person_id, type, is_usable, refused.value IS NOT NULL AS is_refused FROM reached LEFT JOIN refused USING (type, value)
        )
        SELECT person_id AS id,
          max(type = 'phone' AND is_refused) AND NOT max(type = 'phone' AND NOT is_refused AND is_usable) AS refuses_calls,
          max(type = 'fax' AND is_refused) AND NOT max(type = 'fax' AND NOT is_refused AND is_usable) AS refuses_fax,
          max(type = 'email' AND is_refused) AND NOT max(type = 'email' AND NOT is_refused AND is_usable) AS cannot_receive_email
        FROM judged GROUP BY person_id HAVING refuses_calls OR refuses_fax OR cannot_receive_email`,
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results ?? []).map((row) => refusalSchema.parse(row))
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

  /** 持ち主が持つ全ての連絡先の最新の版を、識別子の順に読む。取り消したものと、期間の終わったものも返す。 */
  async readOfOwner(owner: z.infer<typeof rowSchema>["owner"]) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT current.snapshot_json FROM ${contacts} current
        WHERE ${this.ownedBy(owner)} AND ${this.isLatest()} ORDER BY current.record_id`,
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => this.restore(row))
  }

  save(contact: ContactEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(contact),
      key,
    })
  }

  /**
   * 連絡先を全ての版ごと消し、消したことを同じバッチで監査に残す。宣伝のメールの同意か拒否、電話かFAXを断られた記録を持つ
   * 連絡先は trigger が拒否し、請求書と問い合わせからの参照はユースケースが先に確かめる。
   */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  /** 連絡先ごとの最新の版に絞る条件。 */
  private isLatest(): SQL {
    return sql`current.revision = (SELECT max(latest.revision) FROM ${contacts} latest WHERE latest.record_id = current.record_id)`
  }

  /** 持ち主の種類と識別子で絞る条件。部署は組織と部署の両方で照合する。 */
  private ownedBy(owner: z.infer<typeof rowSchema>["owner"]): SQL {
    const type = sql`${this.at("$.owner.type")} = ${owner.type}`

    switch (owner.type) {
      case "person":
        return sql`${type} AND ${this.at("$.owner.person_id")} = ${owner.person_id}`
      case "affiliation":
        return sql`${type} AND ${this.at("$.owner.affiliation_id")} = ${owner.affiliation_id}`
      case "organization":
        return sql`${type} AND ${this.at("$.owner.organization_id")} = ${owner.organization_id}`
      case "department":
        return sql`${type} AND ${this.at("$.owner.organization_id")} = ${owner.organization_id} AND ${this.at("$.owner.department_id")} = ${owner.department_id}`
    }
  }

  /** メールアドレスか番号が同じ連絡先に絞る条件。アドレスは大文字と小文字を区別せず、番号は記号を除いて比べる。 */
  private reaching(value: string): SQL {
    const wanted = ContactChangeValue.plainNumber(value)

    return sql`${this.savedValue()} IN (lower(${wanted}), ${this.withoutSymbols(sql`${wanted}`)})`
  }

  /** 小文字にしたメールアドレスか、記号を除いた番号。式は索引 `contact_value` と同じにする。 */
  private savedValue(): SQL {
    return sql`coalesce(lower(${this.at("$.channel.address")}), ${this.withoutSymbols(this.at("$.channel.number"))})`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(path: string): SQL {
    return sql`json_extract(current.snapshot_json, ${sql.raw(`'${path}'`)})`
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
      fax_refusal: contact.version.fax_refusal,
      undeliverable_on: contact.version.undeliverable_on ?? null,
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
