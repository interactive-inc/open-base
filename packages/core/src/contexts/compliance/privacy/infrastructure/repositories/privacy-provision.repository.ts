import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { privacyProvisionRevisions as provisions } from "@open-base/core/database/schema/compliance/privacy"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: provisions, target: "privacy_provision" }

/** 保存する提供か受領の記録の版。計算した保存の期限を持つ。 */
const privacyProvisionRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  direction: z.enum(["provided", "received"]),
  counterparty: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("organization"), organization_id: z.string() }),
    z.strictObject({ type: z.literal("person"), person_id: z.string() }),
    z.strictObject({
      type: z.literal("text"),
      name: z.string(),
      address: z.string().nullable(),
    }),
  ]),
  counterparty_representative: z.string().nullable(),
  country: z.string(),
  subjects: z.array(
    z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: z.string() }),
      z.strictObject({ type: z.literal("employee"), employee_id: z.string() }),
      z.strictObject({ type: z.literal("text"), description: z.string() }),
    ]),
  ),
  data_items: z.array(z.string()),
  legal_basis: z.enum(["consent", "opt_out", "statutory_exception", "other"]),
  recording_method: z.enum(["each", "bulk", "contract"]),
  contract_reference: z.string().nullable(),
  first_provided_on: z.string(),
  last_provided_on: z.string(),
  acquisition: z
    .strictObject({
      method: z.enum(["declaration", "document", "other"]),
      description: z.string(),
    })
    .nullable(),
  opt_out_published: z.boolean().nullable(),
  reason: z.string(),
  retain_until: z.string(),
})

type PrivacyProvisionRecord = z.infer<typeof privacyProvisionRecordSchema>

/** 記録の本人。社外の人物か従業員。 */
type PrivacyProvisionSubject =
  | Readonly<{ type: "person"; person_id: string }>
  | Readonly<{ type: "employee"; employee_id: string }>

type PrivacyProvisionQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    person_id?: string
    employee_id?: string
    organization_id?: string
    retention_ended_before?: string
    direction?: PrivacyProvisionRecord["direction"]
  }>

export class PrivacyProvisionRepository {
  constructor(private readonly c: Context) {}

  /** 第三者提供と受領の記録を一覧する。本人、相手の組織、向きで絞り、読んだ識別子と版だけを監査に残す。 */
  list(query: PrivacyProvisionQuery) {
    const page = omitKeys(query, [
      "person_id",
      "employee_id",
      "organization_id",
      "direction",
      "retention_ended_before",
    ])

    const snapshot = sql`current.snapshot_json`

    const filters: SQL[] = [
      ...(query.retention_ended_before === undefined
        ? []
        : [sql`json_extract(${snapshot}, '$.retain_until') < ${query.retention_ended_before}`]),
      ...(query.person_id === undefined
        ? []
        : [this.ofSubject(snapshot, { type: "person", person_id: query.person_id })]),
      ...(query.employee_id === undefined
        ? []
        : [this.ofSubject(snapshot, { type: "employee", employee_id: query.employee_id })]),
      ...(query.organization_id === undefined
        ? []
        : [
            sql`json_extract(current.snapshot_json, '$.counterparty.organization_id') = ${query.organization_id}`,
          ]),
      ...(query.direction === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.direction') = ${query.direction}`]),
    ]

    return this.c.var.revisions.read<PrivacyProvisionRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(provisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /**
   * 本人を含む記録の最新の版の識別子と版。開示の書き出しで、参照として残す。上限を一つ超えて読み、超えたかを返す。
   */
  async referencesOf(subject: PrivacyProvisionSubject) {
    const rows = (
      await this.c.env.DB.batch<{ id: string; revision: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.record_id AS id, current.revision AS revision FROM ${provisions} current
          WHERE current.revision = (SELECT max(v.revision) FROM ${provisions} v WHERE v.record_id = current.record_id)
            AND ${this.ofSubject(sql`current.snapshot_json`, subject)}
          ORDER BY current.record_id LIMIT ${PrivacyActionValue.MAX_DISCLOSURE_RECORDS + 1}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return rows?.results ?? []
  }

  /** 識別子と版を指定して記録を書き出す。返す前に、書き出した識別子と版を監査に残す。 */
  async export(references: ReadonlyArray<{ id: string; revision: number }>) {
    if (references.length === 0) {
      return []
    }

    const rows = (
      await this.c.env.DB.batch<{ snapshot_json: string; revision: number }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.snapshot_json AS snapshot_json, current.revision AS revision
          FROM ${provisions} current
          JOIN json_each(${JSON.stringify(references)}) picked
            ON current.record_id = json_extract(picked.value, '$.id')
           AND current.revision = json_extract(picked.value, '$.revision')
          ORDER BY current.record_id`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    await this.c.var.revisions.access.disclose("privacy_provision_disclosure", references)

    return (rows?.results ?? []).map((row) => {
      const record = omitKeys(this.parse(row).record, ["expected_revision"])

      return { ...record, revision: row.revision }
    })
  }

  save(provision: PrivacyProvisionEntity, key: string) {
    const command = {
      id: provision.id,
      expected_revision: provision.baseRevision,
      direction: provision.direction,
      counterparty: provision.counterparty,
      counterparty_representative: provision.counterpartyRepresentative,
      country: provision.country,
      subjects: provision.subjects,
      data_items: provision.dataItems,
      legal_basis: provision.legalBasis,
      recording_method: provision.recordingMethod,
      contract_reference: provision.contractReference,
      first_provided_on: provision.firstProvidedOn,
      last_provided_on: provision.lastProvidedOn,
      acquisition: provision.acquisition,
      opt_out_published: provision.optOutPublished,
      reason: provision.reason,
      retain_until: provision.retainUntil,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 本人を含む記録か。`snapshot` は表の別名の記録の列。 */
  private ofSubject(snapshot: SQL, subject: PrivacyProvisionSubject) {
    const path = subject.type === "person" ? "$.person_id" : "$.employee_id"
    const id = subject.type === "person" ? subject.person_id : subject.employee_id

    return sql`EXISTS (SELECT 1 FROM json_each(${snapshot}, '$.subjects') subject
      WHERE json_extract(subject.value, '$.type') = ${subject.type}
        AND json_extract(subject.value, ${path}) = ${id})`
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return this.parse(stored).provision
  }

  /** 保存した行を読み、制約に合う版であることを確かめる。 */
  private parse(stored: Readonly<{ snapshot_json: string }>) {
    const record = privacyProvisionRecordSchema.parse(JSON.parse(stored.snapshot_json))
    const command = new PrivacyProvisionValue(omitKeys(record, ["retain_until"]))

    return { record, provision: PrivacyProvisionEntity.from(command, record.retain_until) }
  }
}
