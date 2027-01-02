import { FileAccessAdapter } from "@open-base/core/knowledge/file/infrastructure/adapters/file-access.adapter"
import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import { z } from "zod"
import { and, sql, type SQL } from "drizzle-orm"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  fileHeads as heads,
  fileLinks as links,
  fileRevisions as files,
} from "@open-base/core/database/schema/knowledge/file"
import { FileEntity } from "@open-base/core/knowledge/file/domain/entities/file.entity"
import { FileChangeValue } from "@open-base/core/knowledge/file/domain/values/file-change.value"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"
import { FileAttachmentAdapter } from "@open-base/core/knowledge/file/infrastructure/adapters/file-attachment.adapter"
import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { groupBy, omitKeys } from "@open-base/core/lib/utils"
import type { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

/** 保存した版のJSONの形。付け先は、最初の版を足した依頼にあったもの。今の付け先は `file_links` が持つ。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  folder: z.string().nullable().optional(),
  visibility: z.enum(["any", "all"]).optional(),
  attachment_id: z.string(),
  sha256: z.string(),
  file_name: z.string(),
  content_type: z.string(),
  byte_size: z.number(),
  links: z.array(z.strictObject({ type: z.string(), id: z.string() })),
})

/** ファイルの今の付け先と、付けた人と時刻。 */
const linkSchema = z.strictObject({
  file_id: z.string(),
  type: z.string(),
  id: z.string(),
  linked_by_account_id: z.string(),
  linked_at: z.string(),
})

const storage = { table: files, target: "file", head: heads }

type FileQuery = Readonly<{
  /** この記録に付いたファイル。 */
  link?: Readonly<{ type: string; id: string }>
  /** 最新の版の題名かファイル名の一部。 */
  search?: string
  folder?: string
  /** 読み開く本文の大きさの上限。検索語は保存しない。 */
  textBytes?: number
  /** この一つのファイル。 */
  id?: string
  /** 一つのファイルの全ての版を返すか。 */
  history: boolean
  /** 読む人が見てよい、付け先の種類。ほかの種類の付け先は返さない。 */
  visibleTypes: ReadonlyArray<string>
  /** 本人に見せない案件。 */
  hiddenProjectIds: HiddenProjectIds
  offset: number
  limit: number
}>

export class FileRepository {
  private readonly access

  constructor(private readonly c: Context) {
    this.access = new FileAccessAdapter(this.c)
  }

  /**
   * 付け先を指定したときは新しく付けた順、検索だけなら識別子順、履歴は新しい版から返す。
   * 記録を指定したときは、付け先の索引をたどり、一致した一頁分を選ぶ。
   */
  async list(query: FileQuery) {
    if (query.link && !query.visibleTypes.includes(query.link.type)) {
      return []
    }

    const visible = sql`${links.type} IN (SELECT value FROM json_each(${JSON.stringify(query.visibleTypes)}))`

    const ofRecord =
      query.link && sql`${links.type} = ${query.link.type} AND ${links.recordId} = ${query.link.id}`

    const matching = and(
      query.textBytes === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.byte_size') <= ${query.textBytes}
        AND lower(json_extract(current.snapshot_json, '$.content_type')) LIKE 'text/%'`,
      query.search === undefined
        ? undefined
        : sql`(instr(lower(json_extract(current.snapshot_json, '$.name')), lower(${query.search})) > 0
        OR instr(lower(json_extract(current.snapshot_json, '$.file_name')), lower(${query.search})) > 0)`,
    )

    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: ofRecord
          ? this.linkedPage(query, ofRecord, matching)
          : this.searchPage(query, visible, matching),
        order:
          ofRecord &&
          sql`(SELECT ${links.linkedAt} FROM ${links} WHERE ${ofRecord} AND ${links.fileId} = current.record_id) DESC,
            current.record_id DESC`,
      },
      {
        id: query.id,
        history: query.history,
        offset: ofRecord || query.folder ? 0 : query.offset,
        limit: query.limit,
      },
    )

    const linksByFile = groupBy(
      await this.currentLinks(
        rows.map((row) => row.record_id),
        sql`AND ${visible} AND ${this.access.projectScope(sql`${links.fileId}`, query.visibleTypes.includes("project"), query.hiddenProjectIds)}`,
      ),
      (link) => link.file_id,
    )

    return rows.map((row) => ({
      ...row,
      links: (linksByFile.get(row.record_id) ?? []).map((link) => omitKeys(link, ["file_id"])),
    }))
  }

  /** 分類で絞るときは分類の索引で先に一頁を選び、一致する全件の識別子を並べない。 */
  private searchPage(query: FileQuery, visible: SQL, matching: SQL | undefined) {
    const filter = and(
      matching,
      this.access.allows(sql`current.record_id`, query.visibleTypes, query.hiddenProjectIds),
      sql`EXISTS (SELECT 1 FROM ${links} INDEXED BY file_links_file
        WHERE ${links.fileId} = current.record_id AND ${visible})`,
    )

    if (!query.folder) {
      return filter
    }

    return sql`current.record_id IN (
      SELECT current.record_id FROM ${files} AS current INDEXED BY file_revisions_folder
      CROSS JOIN ${heads} AS head
      WHERE json_extract(current.snapshot_json, '$.folder') = ${query.folder}
        AND head.record_id = current.record_id AND head.revision = current.revision AND ${filter}
      ORDER BY current.record_id LIMIT ${query.limit} OFFSET ${query.offset})`
  }

  /** 付けた順に最新の版を調べ、一頁がそろえば止まる。検索しないときは付け先の索引だけで選べる。 */
  private linkedPage(query: FileQuery, ofRecord: SQL, matching: SQL | undefined) {
    const filter = and(
      matching,
      query.folder === undefined
        ? undefined
        : sql`json_extract(current.snapshot_json, '$.folder') = ${query.folder}`,
    )

    const latest =
      filter &&
      sql`EXISTS (
      SELECT 1 FROM ${heads} JOIN ${files} current
        ON current.record_id = ${heads.recordId} AND current.revision = ${heads.revision}
      WHERE ${heads.recordId} = ${links.fileId} AND ${filter})`

    return sql`current.record_id IN (SELECT ${links.fileId} FROM ${links}
      WHERE ${and(ofRecord, latest, this.access.allows(sql`${links.fileId}`, query.visibleTypes, query.hiddenProjectIds))} ORDER BY ${links.linkedAt} DESC, ${links.fileId} DESC
      LIMIT ${query.limit} OFFSET ${query.offset})`
  }

  /** 同じ冪等キーで記録した版と、最新の版を読む。 */
  async load(id: string, key: string, hiddenProjectIds: HiddenProjectIds) {
    const loaded = await this.c.var.revisions.load(files, {
      id,
      key,
      compare: "latest",
      owner: this.access.projectScope(sql`${files.recordId}`, true, hiddenProjectIds),
      head: heads,
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** ファイルの今の付け先。無いファイルでは空。 */
  async links(id: string) {
    return (await this.currentLinks([id])).map(
      (link) => new FileLinkValue({ type: link.type, id: link.id }),
    )
  }

  /** ファイルの版を足し、新しい添付の紐付けと、最初の版の付け先を、同じバッチで残す。 */
  async save(
    file: FileEntity,
    key: string,
    hiddenProjectIds: HiddenProjectIds,
    writableTypes?: ReadonlyArray<string>,
  ) {
    const attachment = file.isAttachmentAdded
      ? await new FileAttachmentAdapter(this.c).prepareLink(file.version)
      : []

    if (attachment instanceof ApplicationError) {
      return attachment
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(file),
      key,
      references:
        writableTypes && file.revision > 1
          ? [this.access.writeGuard(file.id, writableTypes, hiddenProjectIds), ...attachment]
          : attachment,
      after: [
        this.insertLinks(file.id, file.version.links),
        ...this.projectGuard(file.id, file.version.links, hiddenProjectIds),
      ],
    })
  }

  /** ファイルを記録に付け、付けたことを同じバッチで監査に残す。先に消されるか付けられていれば断る。 */
  link(id: string, link: FileLinkValue, hiddenProjectIds: HiddenProjectIds) {
    return this.changeLink(id, link, "file.link.added", [
      this.insertLinks(id, [link]),
      ...this.projectGuard(id, [link], hiddenProjectIds),
    ])
  }

  /**
   * ファイルを記録から外し、外したことを同じバッチで監査に残す。同時に二人が別々の付け先を外すと、どこにも付かないファイルに
   * なるので、ほかの付け先が残ることを同じバッチで確かめる。
   */
  unlink(id: string, link: FileLinkValue) {
    const isThis = sql`type = ${link.type} AND record_id = ${link.id}`

    return this.changeLink(id, link, "file.link.removed", [
      batchGuard(
        this.c.env.DB,
        sql`(SELECT max(${isThis}) AND min(${isThis}) = 0 FROM ${links} WHERE file_id = ${id})`,
      ),
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${links} WHERE file_id = ${id} AND ${isThis}`),
    ])
  }

  /** ファイルを全ての版と付け先ごと消す。付け先に、渡した種類のほかの記録があれば断る。 */
  delete(
    command: RevisionToDelete,
    writableTypes: ReadonlyArray<string>,
    hiddenProjectIds: HiddenProjectIds,
  ) {
    return this.c.var.revisions.delete(storage, {
      id: command.id,
      expected_revision: command.expected_revision,
      references: [this.access.writeGuard(command.id, writableTypes, hiddenProjectIds)],
      dependents: [
        toD1Statement(this.c.env.DB, sql`DELETE FROM ${links} WHERE file_id = ${command.id}`),
      ],
    })
  }

  /** 付け先を一つ変える文を、監査と同じバッチで流す。 */
  private async changeLink(
    id: string,
    link: FileLinkValue,
    action: "file.link.added" | "file.link.removed",
    statements: ReadonlyArray<D1PreparedStatement>,
  ) {
    const access = this.c.var.revisions.access

    try {
      await this.c.env.DB.batch([
        ...access.guards,
        ...statements,
        ...access.audit({
          targetType: storage.target,
          targetId: id,
          action,
          metadata: { type: link.type, id: link.id },
        }),
      ])

      return { id, link }
    } catch (error) {
      if (error instanceof Error && /constraint|malformed JSON/i.test(error.message)) {
        return new ConflictError("file_link_conflict", undefined, { cause: error })
      }

      throw error
    }
  }

  /** 案件を付ける前の確認後に担当者が変わっても、同じバッチで付け直しを止める。 */
  private projectGuard(
    id: string,
    added: ReadonlyArray<FileLinkValue>,
    hiddenProjectIds: HiddenProjectIds,
  ) {
    return added.some((link) => link.type === "project")
      ? [batchGuard(this.c.env.DB, this.access.projectScope(sql`${id}`, true, hiddenProjectIds))]
      : []
  }

  private insertLinks(id: string, added: ReadonlyArray<FileLinkValue>) {
    const access = this.c.var.revisions.access

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${links} (type, record_id, file_id, linked_by_account_id, linked_at)
        SELECT json_extract(value, '$.type'), json_extract(value, '$.id'), ${id}, ${access.accountId},
          ${access.now.toISOString()}
        FROM json_each(${JSON.stringify(added)})`,
    )
  }

  /** ファイルの今の付け先を、付けた順に読む。種類で絞っても、同じ種類の全ての付け先を読まないように、ファイルの索引を指定する。 */
  private async currentLinks(ids: ReadonlyArray<string>, condition: SQL = sql``) {
    const result = (
      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT file_id, type, record_id AS id, linked_by_account_id, linked_at
            FROM ${links} INDEXED BY file_links_file
            WHERE file_id IN (SELECT value FROM json_each(${JSON.stringify(ids)})) ${condition}
            ORDER BY linked_at, type, record_id`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results ?? []).map((row) => linkSchema.parse(row))
  }

  private toRow(file: FileEntity): z.infer<typeof rowSchema> {
    return {
      id: file.id,
      expected_revision: file.version.expected_revision,
      name: file.version.name,
      folder: file.version.folder,
      visibility: file.version.visibility,
      attachment_id: file.version.attachment_id,
      sha256: file.version.sha256,
      file_name: file.version.file_name,
      content_type: file.version.content_type,
      byte_size: file.version.byte_size,
      links: file.version.links.map((link) => ({ type: link.type, id: link.id })),
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return new FileEntity({
      version: new FileChangeValue(rowSchema.parse(JSON.parse(row.snapshot_json))),
      isAttachmentAdded: false,
    })
  }
}
