import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { privacyNoticeRevisions as notices } from "@open-base/core/database/schema/compliance/privacy"
import type { PrivacyNoticeEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-notice.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: notices, target: "privacy_notice" }

/** 保存する公表事項の版。 */
const privacyNoticeRecordSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: privacyFieldsRules.revision,
  title: privacyFieldsRules.text(200),
  body: privacyFieldsRules.text(20000),
  published_on: privacyFieldsRules.date.nullable(),
  reason: privacyFieldsRules.reason,
})

type PrivacyNoticeRecord = z.infer<typeof privacyNoticeRecordSchema>

const parse = (row: { snapshot_json: string }) =>
  privacyNoticeRecordSchema.parse(JSON.parse(row.snapshot_json))

export class PrivacyNoticeRepository {
  constructor(private readonly c: Context) {}

  /** 公表事項の版を一覧する。検索語は題名に一致させる。 */
  list(query: CatalogQuery) {
    return this.c.var.revisions.read<PrivacyNoticeRecord>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(notices, {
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

  save(notice: PrivacyNoticeEntity, key: string) {
    const command = {
      id: notice.id,
      expected_revision: notice.baseRevision,
      title: notice.title,
      body: notice.body,
      published_on: notice.publishedOn,
      reason: notice.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }
}
