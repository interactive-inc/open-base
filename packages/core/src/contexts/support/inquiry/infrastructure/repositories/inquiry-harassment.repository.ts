import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { inquiryHarassmentRevisions as harassment } from "@open-base/core/database/schema/support/inquiry"
import { InquiryHarassmentEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry-harassment.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const revision = z.number().int().min(0).max(2147483646)
const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/** 保存した一つの版。`expected_revision` は一つ前の版の番号を表す。消去した問い合わせでは理由が null になる。 */
const recordSchema = z.strictObject({
  id,
  expected_revision: revision,
  inquiry_id: id,
  raised_on: date,
  raised_by_employee_id: z.string().regex(/^\S{1,128}$/),
  action: z.enum(["flagged", "escalated"]),
  escalated_to: z.string().min(3).max(100).nullable(),
  reason: z.string().nullable(),
})

type InquiryHarassmentRecord = z.infer<typeof recordSchema>

const storage = { table: harassment, target: "inquiry_harassment" }

type InquiryHarassmentQuery = Omit<CatalogQuery, "search" | "id">

export class InquiryHarassmentRepository {
  constructor(private readonly c: Context) {}

  /** 問い合わせのカスタマーハラスメントの事案の版を一覧する。読んだ識別子と版を監査に残す。 */
  list(inquiryId: string, query: InquiryHarassmentQuery) {
    return this.c.var.revisions.read<InquiryHarassmentRecord>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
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

  save(entity: InquiryHarassmentEntity, key: string) {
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

    return this.c.var.revisions.save(storage, { command, key })
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = recordSchema.parse(JSON.parse(stored.snapshot_json))

    return new InquiryHarassmentEntity({
      id: row.id,
      baseRevision: row.expected_revision,
      inquiryId: row.inquiry_id,
      raisedOn: row.raised_on,
      raisedByEmployeeId: row.raised_by_employee_id,
      action: row.action,
      escalatedTo: row.escalated_to,
      reason: row.reason,
    })
  }
}
