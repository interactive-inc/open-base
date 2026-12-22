import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { taxProfileRevisions } from "@open-base/core/database/schema/accounting/tax/taxes"
import {
  taxProfileSnapshotSchema,
  type TaxProfileEntity,
  type TaxProfileSnapshot,
} from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: taxProfileRevisions, target: "tax_profile" }
const parse = (row: { snapshot_json: string }) =>
  taxProfileSnapshotSchema.parse(JSON.parse(row.snapshot_json))

export class TaxProfileRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は名称のほか、取引先の識別子と登録番号に一致させる。読んだ版は監査に残す。 */
  list(query: CatalogQuery, scope?: SQL) {
    return this.c.var.revisions.read<TaxProfileSnapshot>(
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

    const record_id = row.record_id
    const revision = row.revision

    const rest = omitKeys(row, [
      "record_id",
      "revision",
      "actor_account_id",
      "recorded_at",
      "request_id",
    ])

    const snapshot = taxProfileSnapshotSchema.parse({ ...rest, expected_revision: revision - 1 })

    return { id: record_id, revision, snapshot }
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(taxProfileRevisions, {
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

  save(profile: TaxProfileEntity, key: string, references: readonly D1PreparedStatement[]) {
    return this.c.var.revisions.save(storage, {
      command: profile.toSnapshot(),
      key,
      references,
    })
  }
}
