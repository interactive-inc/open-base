import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadRecordKeyFingerprintsAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-record-key-fingerprints.adapter"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { RecordCoveragePageRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-coverage-page.repository"

type OperationOptions = Readonly<{
  env: Readonly<{ ATTACHMENT_KEKS?: string }>
  assertions: ReadonlyArray<D1PreparedStatement>
}>
function versionsSql(pageId: string) {
  return sql`SELECT attachment.kek_version AS version FROM system_record_coverage_pages page
  JOIN json_each(page.snapshot_json,'$.records') item
  JOIN system_preserved_records record ON record.id=json_extract(item.value,'$.preservedRecordId')
  JOIN system_attachments attachment ON attachment.id=record.attachment_id WHERE page.id=${pageId}
  UNION SELECT attachment.kek_version AS version FROM system_record_coverage_pages page
  JOIN json_each(page.snapshot_json,'$.records') item
  JOIN system_attachments attachment ON attachment.id=json_extract(item.value,'$.source.recordId')
  WHERE page.id=${pageId} AND json_extract(item.value,'$.source.formatId')='system-attachment-record'
  ORDER BY version`
}

/** 検査ページの保全本文と元添付に使用する鍵の版を固定し、その設定のdigestを求める。 */
export class ReadRecordRetirementPageKeysAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(options: OperationOptions, pageId: string) {
    const page = await new RecordCoveragePageRepository(this.c).find(options, pageId)

    if (page instanceof Error) {
      return page
    }

    if (page === null) {
      return new Error("retirement coverage page missing")
    }

    try {
      const keys = await new ReadRecordKeyFingerprintsAdapter(this.c).read({
        env: options.env,
        assertions: options.assertions,
        query: versionsSql(pageId),
      })

      if (keys instanceof Error) {
        return keys
      }

      const guard = toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN (SELECT json_group_array(version) FROM (${versionsSql(pageId)})) IS ${JSON.stringify(keys.versions)}
        THEN 1 ELSE json_extract('{}','retirement_storage_versions_changed') END`,
      )

      return Object.freeze({
        storageKeys: keys.fingerprints,
        assertions: Object.freeze([...options.assertions, guard]),
      })
    } catch (cause) {
      return new Error("retirement storage keys unavailable", { cause })
    }
  }
}
