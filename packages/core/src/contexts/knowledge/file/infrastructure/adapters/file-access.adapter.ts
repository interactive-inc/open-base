import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import { sql, type SQL } from "drizzle-orm"
import {
  fileHeads as heads,
  fileLinks as links,
  fileRevisions as files,
} from "@open-base/core/database/schema/knowledge/file"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 付け先を一つ読めることに加え、最新の版で全てを求めた場合だけ残りも照合する。前の版にも同じ制限を掛ける。 */
export class FileAccessAdapter {
  constructor(private readonly c: Context) {}

  /** 担当者に限定した案件の添付は、公開の記録にも付いていても、案件を読める人だけに見せる。 */
  projectScope(id: SQL, projectAllowed: boolean, hiddenProjectIds: HiddenProjectIds) {
    const hidden = hiddenProjectIds(
      projectAllowed ? (this.c.var.revisions.access.employeeId ?? null) : null,
    )

    return sql`(NOT EXISTS (SELECT 1 FROM ${links} WHERE type = 'project')
      OR ${id} NOT IN (SELECT linked.file_id FROM ${links} AS linked
        WHERE linked.type = 'project' AND linked.record_id IN (${hidden})))`
  }

  /** 先に索引で対象の制限付きの版を探す。制限のない記録では他の付け先を調べない。 */
  allows(id: SQL, types: ReadonlyArray<string>, hiddenProjectIds: HiddenProjectIds) {
    return sql`${this.projectScope(id, types.includes("project"), hiddenProjectIds)} AND NOT EXISTS (
      SELECT 1 FROM ${files} AS restricted INDEXED BY file_revisions_restricted
      CROSS JOIN ${heads} AS latest
      WHERE restricted.record_id = ${id}
        AND json_extract(restricted.snapshot_json, '$.visibility') = 'all'
        AND latest.record_id = restricted.record_id AND latest.revision = restricted.revision
        AND ${this.hasOtherType(id, types)})`
  }

  /** 差し替え時は全て、付け外し時は制限のあるファイルで全ての付け先を直せることを確かめる。 */
  writeGuard(
    id: string,
    writable: ReadonlyArray<string>,
    hiddenProjectIds: HiddenProjectIds,
    visible?: ReadonlyArray<string>,
  ) {
    return batchGuard(
      this.c.env.DB,
      visible
        ? sql`${this.hasVisibleLink(id, visible)} AND ${this.allows(sql`${id}`, writable, hiddenProjectIds)}`
        : sql`${this.projectScope(sql`${id}`, writable.includes("project"), hiddenProjectIds)} AND NOT ${this.hasOtherType(sql`${id}`, writable)}`,
    )
  }

  /** 取り出しと監査の時点でも、現在の付け先と制限を確かめる。本文検索では版の差し替えも検出する。 */
  readGuard(
    id: string,
    visible: ReadonlyArray<string>,
    revision: number,
    attachmentId: string,
    hiddenProjectIds: HiddenProjectIds,
    latestOnly?: boolean,
  ) {
    const unchanged = !latestOnly
      ? sql``
      : sql`AND EXISTS (SELECT 1 FROM ${heads} WHERE record_id = ${id} AND revision = ${revision})`

    return batchGuard(
      this.c.env.DB,
      sql`${this.hasVisibleLink(id, visible)} AND ${this.allows(sql`${id}`, visible, hiddenProjectIds)} ${unchanged}
        AND EXISTS (SELECT 1 FROM ${files}
          WHERE record_id=${id} AND revision=${revision}
          AND json_extract(snapshot_json, '$.attachment_id')=${attachmentId})`,
    )
  }

  private hasVisibleLink(id: string, visible: ReadonlyArray<string>) {
    return sql`EXISTS (SELECT 1 FROM ${links} INDEXED BY file_links_file
      WHERE file_id = ${id} AND type IN (SELECT value FROM json_each(${JSON.stringify(visible)})))`
  }

  private hasOtherType(id: SQL, types: ReadonlyArray<string>) {
    return sql`EXISTS (SELECT 1 FROM ${links} AS other INDEXED BY file_links_file
      WHERE other.file_id = ${id} AND other.type NOT IN (SELECT value FROM json_each(${JSON.stringify(types)})))`
  }
}
