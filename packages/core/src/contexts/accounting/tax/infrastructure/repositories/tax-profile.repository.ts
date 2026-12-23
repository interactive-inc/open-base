import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax"
import { z } from "zod"
import { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import { TaxProfileChangeValue } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: taxProfileRevisions, target: "tax_profile" }

/** 保存した版のJSONの形。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  subject: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("self") }),
    z.strictObject({
      type: z.literal("counterparty"),
      counterparty_id: z.string(),
      counterparty_revision: z.number(),
      counterparty_name: z.string(),
    }),
  ]),
  taxable: z.enum(["taxable", "exempt", "unknown"]),
  registrations: z.array(
    z.strictObject({
      number: z.string(),
      effective_on: z.string(),
      expires_on: z.string().nullable(),
    }),
  ),
  confirmation: z
    .strictObject({
      checked_on: z.string(),
      source: z.enum(["public_registry", "invoice", "declaration"]),
      note: z.string().nullable(),
    })
    .nullable(),
  invoice_rounding: z.enum(["floor", "ceil", "half_up"]).nullable(),
  status: z.enum(["active", "voided"]),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("registered") }),
    z.strictObject({ type: z.literal("updated") }),
    z.strictObject({ type: z.literal("corrected") }),
    z.strictObject({ type: z.literal("voided") }),
  ]),
  reason: z.string(),
  subject_key: z.string(),
})

export class TaxProfileRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は名称のほか、取引先の識別子と登録番号に一致させる。読んだ版は監査に残す。 */
  list(query: CatalogQuery, scope?: SQL) {
    return this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.subject.counterparty_id')=${search} OR EXISTS (SELECT 1 FROM json_each(current.snapshot_json,'$.registrations') r WHERE json_extract(r.value,'$.number')=${search})`,
        scope,
      },
      query,
    )
  }

  /** 自社か一つの取引先の、取り消していない最新の版。無ければnull。 */
  async findCurrent(subjectKey: string) {
    const row = (
      await this.list(
        { history: false, offset: 0, limit: 1 },
        sql`json_extract(current.snapshot_json,'$.subject_key')=${subjectKey} AND json_extract(current.snapshot_json,'$.status')='active'`,
      )
    )[0]

    if (!row) {
      return null
    }

    const rest = omitKeys(row, [
      "record_id",
      "revision",
      "actor_account_id",
      "recorded_at",
      "request_id",
    ])

    return this.restore({ ...rest, expected_revision: row.revision - 1 })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(taxProfileRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.parse(loaded.replay) : null,
      latest: loaded.current ? this.parse(loaded.current) : null,
    }
  }

  save(profile: TaxProfileEntity, key: string) {
    return this.c.var.revisions.save(storage, { command: this.toRow(profile), key })
  }

  private toRow(profile: TaxProfileEntity): z.infer<typeof rowSchema> {
    return {
      id: profile.id,
      expected_revision: profile.version.expected_revision,
      name: profile.version.name,
      subject: profile.version.subject,
      taxable: profile.version.taxable,
      registrations: profile.version.registrations,
      confirmation: profile.version.confirmation,
      invoice_rounding: profile.version.invoice_rounding,
      status: profile.version.status,
      change: profile.version.change,
      reason: profile.version.reason,
      subject_key: profile.subjectKey,
    }
  }

  private parse(row: Readonly<{ snapshot_json: string }>) {
    return this.restore(JSON.parse(row.snapshot_json))
  }

  /** 保存したJSONから版を組み立てる。相手の文字列は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: unknown) {
    const row = rowSchema.parse(stored)

    const profile = new TaxProfileEntity({
      version: new TaxProfileChangeValue(omitKeys(row, ["subject_key"])),
    })

    if (profile.subjectKey !== row.subject_key) {
      throw new Error("inconsistent tax profile")
    }

    return profile
  }
}
