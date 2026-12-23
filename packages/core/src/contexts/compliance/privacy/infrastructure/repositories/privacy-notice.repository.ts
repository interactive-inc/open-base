import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { privacyNoticeRevisions as notices } from "@open-base/core/database/schema/compliance/privacy"
import { PrivacyNoticeEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-notice.entity"
import { PrivacyNoticeValue } from "@open-base/core/compliance/privacy/domain/values/privacy-notice.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: notices, target: "privacy_notice" }

/** 保存する公表事項の版。 */
const privacyNoticeRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  title: z.string(),
  body: z.string(),
  published_on: z.string().nullable(),
  reason: z.string(),
})

type PrivacyNoticeRecord = z.infer<typeof privacyNoticeRecordSchema>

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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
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

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return PrivacyNoticeEntity.from(
      new PrivacyNoticeValue(privacyNoticeRecordSchema.parse(JSON.parse(stored.snapshot_json))),
    )
  }
}
