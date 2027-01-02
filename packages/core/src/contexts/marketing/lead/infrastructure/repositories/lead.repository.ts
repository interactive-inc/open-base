import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, or, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  leadHeads as heads,
  leadRevisions as leads,
} from "@open-base/core/database/schema/marketing/lead"
import { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"
import { LeadEntity } from "@open-base/core/marketing/lead/domain/entities/lead.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { isLatestCatalogRevision } from "@open-base/core/lib/d1/is-latest-catalog-revision"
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
 * 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。会社名の読み、確かめた人物、メールが届かなかった日、FAXを
 * 断られた記録、取引を始めた日は、それらを持つ前の版には無い。
 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  company_name: z.string().nullable(),
  company_name_kana: z.string().nullable().default(null),
  organization_id: z.string().nullable(),
  person_name: z.string().nullable(),
  person_id: z.string().nullable().default(null),
  department: z.string().nullable(),
  title: z.string().nullable(),
  phone: z.string().nullable(),
  mobile_phone: z.string().nullable(),
  fax: z.string().nullable(),
  email: z.string().nullable(),
  email_undeliverable_on: z.string().nullable().default(null),
  address: z
    .strictObject({
      postal_code: z.string().nullable(),
      region: z.string().nullable(),
      city: z.string().nullable(),
      lines: z.array(z.string()),
    })
    .nullable(),
  website: z.string().nullable(),
  industry: z.string().nullable(),
  employee_count: z.number().nullable(),
  source: z.string().nullable(),
  acquired_on: z.string().nullable(),
  status: z.enum(["new", "working", "nurturing", "excluded", "converted"]),
  excluded_reason: z
    .enum(["duplicate", "refused", "unreachable", "not_target", "closed", "other"])
    .nullable(),
  duplicate_of_id: z.string().nullable(),
  call_refusal: refusal.nullable(),
  fax_refusal: refusal.nullable().default(null),
  marketing_email: z
    .strictObject({ consent: marketingEvent.nullable(), refusal: marketingEvent.nullable() })
    .nullable(),
  owner_employee_id: z.string().nullable(),
  note: z.string().nullable(),
  converted_on: z.string().nullable().default(null),
  /** 理由。省ける。書いたときは版に残す。 */
  reason: z.string().optional(),
})

const storage = { table: leads, target: "lead", head: heads }

type LeadFilter = Readonly<{
  /** この識別子のどれかのリード。 */
  ids?: readonly string[]
  /** この識別子より後のリード。 */
  after?: string
  search?: string
  phone?: string
  fax?: string
  email?: string
  organization_id?: string
  person_id?: string
  duplicate_of_id?: string
  /** 担当の従業員。null は、担当が決まっていないリード。 */
  owner_employee_id?: string | null
  status?: z.infer<typeof rowSchema>["status"]
  source?: string
  region?: string
  industry?: string
  min_employee_count?: number
  max_employee_count?: number
  acquired_from?: string
  acquired_until?: string
}>

/** 声を掛けてはいけない印だけを読んだ行。 */
const refusalSchema = z.object({
  id: z.string(),
  is_excluded: z.number().transform((value) => value === 1),
  refuses_calls: z.number().transform((value) => value === 1),
  refuses_fax: z.number().transform((value) => value === 1),
  cannot_receive_email: z.number().transform((value) => value === 1),
})

/** 番号の書き方で違う記号。番号を比べるときに除く。索引 `lead_phone` と `lead_fax` の式と同じ並びにする。 */
const NUMBER_SYMBOLS = [" ", "-", "(", ")", "+", ".", "/", "ー", "‐", "−"]

export class LeadRepository {
  constructor(private readonly c: Context) {}

  /**
   * リードの版を識別子の順に一覧する。続きは最後の識別子（`after`）から読むので、奥の頁でも読み飛ばす行が無い。検索語は
   * 会社名とその読みと氏名の一部に、電話番号、FAXの番号、メールアドレスは全体に一致させる。読んだ識別子と版だけを監査に残し、
   * 氏名、番号、アドレス、検索語は残さない。前の版に無い項目は null で返す。
   */
  async list(query: CatalogQuery & LeadFilter) {
    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        // 担当ごとの一覧は、索引 `lead_owner` が持つ識別子の順に読む。
        order: query.owner_employee_id ? sql`current.record_id` : undefined,
        // 名前の検索は、版の本文を読まない `matching` が受け持つ。
        predicate: () => sql`0`,
        scope: this.conditions(query),
      },
      { id: query.id, history: query.history, offset: query.offset, limit: query.limit },
    )

    return rows.map((row) => ({
      ...row,
      company_name_kana: row.company_name_kana ?? null,
      person_id: row.person_id ?? null,
      email_undeliverable_on: row.email_undeliverable_on ?? null,
      fax_refusal: row.fax_refusal ?? null,
      converted_on: row.converted_on ?? null,
    }))
  }

  /**
   * 一覧と同じ条件に当たるリードの、声を掛けてはいけない印だけを、件数によらず全て読む。氏名や連絡先は返さない。取引を始めた
   * リードは、その後の拒否が社外の連絡先に残り、リードだけを見ると見落とすので、対象外と同じに数える。名簿を入れ直すと、断った
   * 相手が新しいリードとして入るので、同じ番号かアドレスを持つほかのリードが断っていても、断られたとみなす。電話は、断られて
   * いない番号がほかにあれば、断られていないとみなす。宣伝のメールは、拒否より後の日に改めて同意を受けていれば、断られていない
   * とみなす。メールが届かなかったアドレスは、断られたのと同じに数える。
   */
  async refusals(filter: LeadFilter, on: string) {
    const latest = this.latest()
    const phone = this.withoutSymbols(this.at("current", "$.phone"))
    const mobilePhone = this.withoutSymbols(this.at("current", "$.mobile_phone"))
    const fax = this.withoutSymbols(this.at("current", "$.fax"))
    const email = sql`lower(${this.at("current", "$.email")})`
    const refusesCalls = sql`${this.at("current", "$.call_refusal.on")} IS NOT NULL`
    const refusesFax = sql`${this.at("current", "$.fax_refusal.on")} IS NOT NULL`
    const undeliverable = this.at("current", "$.email_undeliverable_on")
    const refusal = this.at("current", "$.marketing_email.refusal.on")
    const consent = this.effectiveConsent(on)

    const statement = toD1Statement(
      this.c.env.DB,
      sql`WITH chosen AS MATERIALIZED (
          SELECT current.record_id AS id, ${this.at("current", "$.status")} IN ('excluded', 'converted') AS is_excluded,
            ${refusesCalls} AS refuses_calls, ${refusesFax} AS refuses_fax,
            coalesce(${refusal} >= coalesce(${consent}, ''), 0) OR ${undeliverable} IS NOT NULL AS cannot_receive_email,
            nullif(${phone}, '') AS phone, nullif(${mobilePhone}, '') AS mobile_phone, nullif(${fax}, '') AS fax, ${email} AS email
          FROM ${latest} WHERE ${this.conditions(filter) ?? sql`1`}
        ), refused_number AS MATERIALIZED (
          SELECT number FROM (SELECT phone AS number FROM chosen UNION SELECT mobile_phone FROM chosen)
          WHERE EXISTS (SELECT 1 FROM ${latest} WHERE ${phone} = number AND ${refusesCalls})
            OR EXISTS (SELECT 1 FROM ${latest} WHERE ${mobilePhone} = number AND ${refusesCalls})
        ), refused_fax AS MATERIALIZED (
          SELECT number FROM (SELECT DISTINCT fax AS number FROM chosen)
          WHERE EXISTS (SELECT 1 FROM ${latest} WHERE ${fax} = number AND ${refusesFax})
        ), refused_address AS (
          SELECT address FROM (SELECT DISTINCT email AS address FROM chosen) CROSS JOIN ${latest}
          WHERE ${email} = address
          GROUP BY address HAVING max(${refusal}) >= coalesce(max(${consent}), '') OR max(${undeliverable}) IS NOT NULL
        )
        SELECT id, is_excluded,
          refuses_calls OR coalesce(coalesce(phone, mobile_phone) IN (SELECT number FROM refused_number)
            AND coalesce(mobile_phone, phone) IN (SELECT number FROM refused_number), 0) AS refuses_calls,
          refuses_fax OR coalesce(fax IN (SELECT number FROM refused_fax), 0) AS refuses_fax,
          cannot_receive_email OR coalesce(email IN (SELECT address FROM refused_address), 0) AS cannot_receive_email
        FROM chosen`,
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results ?? []).map((row) => refusalSchema.parse(row))
  }

  /** 同じ番号を持つリードのどれかが、最後に電話を断った記録。どれも断っていなければ null。 */
  async latestCallRefusal(phone: string) {
    const refusal = await this.latestRefusal({ phone }, "$.call_refusal", sql`NULL`)

    return rowSchema.shape.call_refusal.parse(refusal)
  }

  /** 同じ番号を持つリードのどれかが、最後にFAXを断った記録。どれも断っていなければ null。 */
  async latestFaxRefusal(fax: string) {
    const refusal = await this.latestRefusal({ fax }, "$.fax_refusal", sql`NULL`)

    return rowSchema.shape.fax_refusal.parse(refusal)
  }

  /** 同じアドレスを持つリードのどれかに、最後にメールが届かなかった日。どれにも無ければ null。 */
  async latestUndeliverableOn(email: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`SELECT max(${this.at("current", "$.email_undeliverable_on")}) AS undeliverable_on
        FROM ${this.latest()} WHERE ${this.conditions({ email })}`,
    )

    const result = (
      await this.c.env.DB.batch<{ undeliverable_on: string | null }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return result?.results[0]?.undeliverable_on ?? null
  }

  /**
   * 同じアドレスを持つリードのどれかが、最後に宣伝のメールを断った記録。どれも断っていないか、`refusals` と同じく、断った日
   * より後に改めて同意を受けていれば null。
   */
  async latestEmailRefusal(email: string, on: string) {
    const consentedOn = this.effectiveConsent(on)
    const refusal = await this.latestRefusal({ email }, "$.marketing_email.refusal", consentedOn)

    return marketingEvent.nullable().parse(refusal)
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(leads, {
      id,
      key,
      compare: "latest",
      head: heads,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** リードの最新の版。無ければ null。残した方のリードと、消すリードを確かめるために読む。 */
  async find(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ snapshot_json: leads.snapshotJson })
        .from(leads)
        .innerJoin(
          heads,
          and(eq(heads.recordId, leads.recordId), eq(heads.revision, leads.revision)),
        )
        .where(eq(heads.recordId, id)),
    )

    const result = (
      await this.c.env.DB.batch<{ snapshot_json: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? this.restore(row) : null
  }

  /** 別のリードの最新の版が、このリードを残した方として指しているか。 */
  async isSurvivor(id: string) {
    const statement = toD1Statement(
      this.c.env.DB,
      new QueryBuilder()
        .select({ one: sql<number>`1` })
        .from(leads)
        .where(
          and(
            sql`json_extract(${leads.snapshotJson}, '$.duplicate_of_id') = ${id}`,
            isLatestCatalogRevision(storage, leads),
          ),
        )
        .limit(1),
    )

    const result = (
      await this.c.env.DB.batch([statement, ...this.c.var.revisions.access.guards])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  save(lead: LeadEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(lead), key })
  }

  /** リードを全ての版ごと消し、消したことを同じバッチで監査に残す。 */
  delete(command: RevisionToDelete) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
    })
  }

  private effectiveConsent(on: string) {
    const date = this.at("current", "$.marketing_email.consent.on")

    return sql`CASE WHEN ${date} <= ${on} THEN ${date} END`
  }

  /** 条件に当たるリードの最新の版が持つ `path` の記録のうち、一番新しい日のもの。それより後の日に同意があれば null。 */
  private async latestRefusal(
    filter: LeadFilter,
    path: "$.call_refusal" | "$.fax_refusal" | "$.marketing_email.refusal",
    consentedOn: SQL,
  ): Promise<unknown> {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`WITH same AS MATERIALIZED (
          SELECT ${this.at("current", path)} AS refusal, ${this.at("current", `${path}.on`)} AS refused_on,
            ${consentedOn} AS consented_on
          FROM ${this.latest()} WHERE ${this.conditions(filter)}
        )
        SELECT refusal FROM same WHERE refused_on >= (SELECT coalesce(max(consented_on), '') FROM same)
        ORDER BY refused_on DESC LIMIT 1`,
    )

    const result = (
      await this.c.env.DB.batch<{ refusal: string }>([
        statement,
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    return row ? JSON.parse(row.refusal) : null
  }

  /** 最新の版だけを、別名 `current` で読む表。 */
  private latest(): SQL {
    return sql`${leads} current JOIN ${heads} head ON head.record_id = current.record_id AND head.revision = current.revision`
  }

  /** 版の表の別名 `current` に対する絞り込みの条件。何も絞らなければ undefined。 */
  private conditions(filter: LeadFilter): SQL | undefined {
    const phone =
      filter.phone === undefined
        ? undefined
        : this.withoutSymbols(sql`${filter.phone.normalize("NFKC")}`)

    const fax =
      filter.fax === undefined
        ? undefined
        : this.withoutSymbols(sql`${filter.fax.normalize("NFKC")}`)

    return and(
      filter.ids === undefined
        ? undefined
        : sql`current.record_id IN (SELECT value FROM json_each(${JSON.stringify(filter.ids)}))`,
      filter.after === undefined ? undefined : sql`current.record_id > ${filter.after}`,
      phone &&
        or(
          sql`${this.withoutSymbols(this.at("current", "$.phone"))} = ${phone}`,
          sql`${this.withoutSymbols(this.at("current", "$.mobile_phone"))} = ${phone}`,
        ),
      fax && sql`${this.withoutSymbols(this.at("current", "$.fax"))} = ${fax}`,
      filter.email === undefined
        ? undefined
        : sql`lower(${this.at("current", "$.email")}) = lower(${filter.email})`,
      this.same("current", "$.organization_id", filter.organization_id),
      this.same("current", "$.person_id", filter.person_id),
      this.same("current", "$.duplicate_of_id", filter.duplicate_of_id),
      this.same("current", "$.owner_employee_id", filter.owner_employee_id ?? undefined),
      this.matching(filter),
    )
  }

  /**
   * 当たりが多いか、広い範囲を調べる条件。担当の無いこと、状態、経路、都道府県、業種、会社名かその読みか氏名の一部、従業員数と
   * 取得日の幅は、版の本文を読まず、索引 `lead_search` だけで確かめる。
   */
  private matching(filter: LeadFilter): SQL | undefined {
    const conditions = and(
      filter.owner_employee_id === null
        ? sql`${this.at("matched", "$.owner_employee_id")} IS NULL`
        : undefined,
      this.same("matched", "$.status", filter.status),
      this.same("matched", "$.source", filter.source),
      this.same("matched", "$.address.region", filter.region),
      this.same("matched", "$.industry", filter.industry),
      filter.search === undefined
        ? undefined
        : or(
            sql`instr(lower(${this.at("matched", "$.company_name")}), lower(${filter.search})) > 0`,
            sql`instr(lower(${this.at("matched", "$.company_name_kana")}), lower(${filter.search})) > 0`,
            sql`instr(lower(${this.at("matched", "$.person_name")}), lower(${filter.search})) > 0`,
          ),
      filter.min_employee_count === undefined
        ? undefined
        : sql`${this.at("matched", "$.employee_count")} >= ${filter.min_employee_count}`,
      filter.max_employee_count === undefined
        ? undefined
        : sql`${this.at("matched", "$.employee_count")} <= ${filter.max_employee_count}`,
      filter.acquired_from === undefined
        ? undefined
        : sql`${this.at("matched", "$.acquired_on")} >= ${filter.acquired_from}`,
      filter.acquired_until === undefined
        ? undefined
        : sql`${this.at("matched", "$.acquired_on")} <= ${filter.acquired_until}`,
    )

    return (
      conditions &&
      sql`EXISTS (SELECT 1 FROM ${leads} matched INDEXED BY lead_search WHERE matched.record_id = current.record_id AND matched.revision = current.revision AND ${conditions})`
    )
  }

  /** 項目が値と同じ版に絞る条件。 */
  private same(
    table: "current" | "matched",
    path: string,
    value: string | undefined,
  ): SQL | undefined {
    return value === undefined ? undefined : sql`${this.at(table, path)} = ${value}`
  }

  /** 版の一つの項目。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。 */
  private at(table: "current" | "matched", path: string): SQL {
    return sql`json_extract(${sql.raw(table)}.snapshot_json, ${sql.raw(`'${path}'`)})`
  }

  private withoutSymbols(number: SQL): SQL {
    return NUMBER_SYMBOLS.reduce(
      (rest, symbol) => sql`replace(${rest}, ${sql.raw(`'${symbol}'`)}, '')`,
      number,
    )
  }

  private toRow(lead: LeadEntity): z.infer<typeof rowSchema> {
    return {
      id: lead.id,
      expected_revision: lead.version.expected_revision,
      company_name: lead.version.company_name,
      company_name_kana: lead.version.company_name_kana ?? null,
      organization_id: lead.version.organization_id,
      person_name: lead.version.person_name,
      person_id: lead.version.person_id,
      department: lead.version.department,
      title: lead.version.title,
      phone: lead.version.phone,
      mobile_phone: lead.version.mobile_phone,
      fax: lead.version.fax,
      email: lead.version.email,
      email_undeliverable_on: lead.version.email_undeliverable_on ?? null,
      address: lead.version.address,
      website: lead.version.website,
      industry: lead.version.industry,
      employee_count: lead.version.employee_count,
      source: lead.version.source,
      acquired_on: lead.version.acquired_on,
      status: lead.version.status,
      excluded_reason: lead.version.excluded_reason,
      duplicate_of_id: lead.version.duplicate_of_id,
      call_refusal: lead.version.call_refusal,
      fax_refusal: lead.version.fax_refusal,
      marketing_email: lead.version.marketing_email,
      owner_employee_id: lead.version.owner_employee_id,
      note: lead.version.note,
      converted_on: lead.version.converted_on ?? null,
      reason: lead.version.reason,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new LeadEntity({
      version: new LeadChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
    })
  }
}
