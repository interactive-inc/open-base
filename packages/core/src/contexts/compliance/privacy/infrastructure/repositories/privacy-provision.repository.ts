import { z } from "zod"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { privacyProvisionRevisions as provisions } from "@open-base/core/database/schema/compliance/privacy"
import type { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: provisions, target: "privacy_provision" }

/** 保存する提供か受領の記録の版。計算した保存の期限を持つ。 */
const privacyProvisionRecordSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: privacyFieldsRules.revision,
  direction: z.enum(["provided", "received"]),
  counterparty: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("organization"), organization_id: privacyFieldsRules.id }),
    z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
    z.strictObject({
      type: z.literal("text"),
      name: privacyFieldsRules.asGiven(200),
      address: privacyFieldsRules.asGiven(500).nullable(),
    }),
  ]),
  counterparty_representative: privacyFieldsRules.asGiven(200).nullable(),
  country: z.string().regex(/^[A-Z]{2}$/u),
  subjects: privacyFieldsRules.distinct(
    z.discriminatedUnion("type", [
      z.strictObject({ type: z.literal("person"), person_id: privacyFieldsRules.id }),
      z.strictObject({ type: z.literal("employee"), employee_id: privacyFieldsRules.id }),
      z.strictObject({ type: z.literal("text"), description: privacyFieldsRules.asGiven(500) }),
    ]),
    100,
  ),
  data_items: privacyFieldsRules.distinct(privacyFieldsRules.text(200), 50),
  legal_basis: z.enum(["consent", "opt_out", "statutory_exception", "other"]),
  recording_method: z.enum(["each", "bulk", "contract"]),
  contract_reference: privacyFieldsRules.text(500).nullable(),
  first_provided_on: privacyFieldsRules.date,
  last_provided_on: privacyFieldsRules.date,
  acquisition: z
    .strictObject({
      method: z.enum(["declaration", "document", "other"]),
      description: privacyFieldsRules.text(3000),
    })
    .nullable(),
  opt_out_published: z.boolean().nullable(),
  reason: privacyFieldsRules.reason,
  retain_until: privacyFieldsRules.date,
})

type PrivacyProvisionRecord = z.infer<typeof privacyProvisionRecordSchema>

const parse = (row: { snapshot_json: string }) =>
  privacyProvisionRecordSchema.parse(JSON.parse(row.snapshot_json))

/** 記録の本人。社外の人物か従業員。 */
type PrivacyProvisionSubject =
  | Readonly<{ type: "person"; person_id: string }>
  | Readonly<{ type: "employee"; employee_id: string }>

type PrivacyProvisionQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    person_id?: string
    employee_id?: string
    organization_id?: string
    direction?: PrivacyProvisionRecord["direction"]
  }>

/** 本人を含む記録か。`snapshot` は表の別名の記録の列。 */
function ofSubject(snapshot: SQL, subject: PrivacyProvisionSubject) {
  const fields =
    subject.type === "person"
      ? ["$.person_id", subject.person_id]
      : ["$.employee_id", subject.employee_id]
  const path = fields[0]
  const value = fields[1]
  return sql`EXISTS (SELECT 1 FROM json_each(${snapshot}, '$.subjects') subject
    WHERE json_extract(subject.value, '$.type') = ${subject.type}
      AND json_extract(subject.value, ${path}) = ${value})`
}

export class PrivacyProvisionRepository {
  constructor(private readonly c: Context) {}

  /** 第三者提供と受領の記録を一覧する。本人、相手の組織、向きで絞り、読んだ識別子と版だけを監査に残す。 */
  list(query: PrivacyProvisionQuery) {
    const person_id = query.person_id
    const employee_id = query.employee_id
    const organization_id = query.organization_id
    const direction = query.direction
    const page = omitKeys(query, ["person_id", "employee_id", "organization_id", "direction"])
    const snapshot = sql`current.snapshot_json`

    const filters: SQL[] = [
      ...(person_id === undefined ? [] : [ofSubject(snapshot, { type: "person", person_id })]),
      ...(employee_id === undefined
        ? []
        : [ofSubject(snapshot, { type: "employee", employee_id })]),
      ...(organization_id === undefined
        ? []
        : [
            sql`json_extract(current.snapshot_json, '$.counterparty.organization_id') = ${organization_id}`,
          ]),
      ...(direction === undefined
        ? []
        : [sql`json_extract(current.snapshot_json, '$.direction') = ${direction}`]),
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

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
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
            AND ${ofSubject(sql`current.snapshot_json`, subject)}
          ORDER BY current.record_id LIMIT ${privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS + 1}`,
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
      const record = omitKeys(parse(row), ["expected_revision"])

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
}
