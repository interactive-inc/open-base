import {
  InquiryHarassmentValue,
  type StoredInquiryHarassment,
} from "@open-base/core/support/inquiry/domain/values/inquiry-harassment.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inquiryHarassmentRevisions as harassment } from "@open-base/core/database/schema/support/inquiry/inquiries"
import type { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: harassment, target: "inquiry_harassment" }
const parse = (row: { snapshot_json: string }) =>
  InquiryHarassmentValue.storedInquiryHarassmentSchema.parse(JSON.parse(row.snapshot_json))

export type InquiryHarassmentQuery = Omit<CatalogQuery, "search" | "id">

export class InquiryHarassmentRepository {
  constructor(private readonly c: Context) {}

  /** 問い合わせのカスタマーハラスメントの事案の版を一覧する。読んだ識別子と版を監査に残す。 */
  list(inquiryId: string, query: InquiryHarassmentQuery) {
    return this.c.var.revisions.read<StoredInquiryHarassment>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.inquiry_id') = ${inquiryId}`,
      },
      { ...query, search: undefined },
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(harassment, {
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

  /** 問い合わせに別の事案があるか。一つの問い合わせに事案は一つ。 */
  async hasOtherCase(inquiryId: string, id: string) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT 1 FROM ${harassment}
          WHERE json_extract(snapshot_json, '$.inquiry_id') = ${inquiryId} AND record_id <> ${id}
          LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    return (result?.results.length ?? 0) > 0
  }

  save(entity: InquiryHarassmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      id: entity.id,
      expected_revision: entity.baseRevision,
      inquiry_id: entity.inquiryId,
      raised_on: entity.raisedOn,
      raised_by_employee_id: entity.raisedByEmployeeId,
      action: entity.action,
      escalated_to: entity.escalatedTo,
      reason: entity.reason,
    }
    return this.c.var.revisions.save(storage, { command, key, references })
  }
}
