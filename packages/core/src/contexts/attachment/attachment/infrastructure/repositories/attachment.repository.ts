import { AuthorizationRecheckFailureValue } from "@open-base/core/access/authorization/domain/values/authorization-recheck-failure.value"
import { systemAttachments } from "@open-base/core/database/schema/attachment/attachment"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { isAbortedByGuard } from "@open-base/core/lib/database/is-aborted-by-guard"
import { ConflictError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import { AttachmentEntity } from "@open-base/core/attachment/attachment/domain/entities/attachment.entity"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { and, eq, getTableColumns, inArray, isNull, lt, sql, type SQL } from "drizzle-orm"

/** 読んだ添付が変わっていないかを確かめる列。掃除を後へ回す印は、添付の中身ではないので含めない。 */
const columns = Object.entries(omitKeys(getTableColumns(systemAttachments), ["purgeFailedAt"]))

/** 紐付けと閲覧の直前に確かめる列。誰が、どの状態の、どの内容を、どの鍵で開くか。残りの列は、この列と一緒にしか変わらない。 */
const watched = [
  "ownerAccountId",
  "status",
  "scanState",
  "plaintextSha256",
  "fileName",
  "contentType",
  "byteSize",
  "wrappedDek",
] as const

/** 添付の行の読み書き。本体の所在と復号鍵を持つ唯一の場所。 */
export class AttachmentRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findById(id: string): Promise<AttachmentEntity | null | SystemAttachmentError> {
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAttachments)
        .where(eq(systemAttachments.id, id))

      return rows[0] === undefined ? null : new AttachmentEntity(rows[0])
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_read_failed",
        "添付の取得に失敗しました",
        { cause },
      )
    }
  }

  /** 識別子の順に返す。行の無い識別子は抜ける。 */
  async findByIds(
    ids: ReadonlyArray<string>,
  ): Promise<ReadonlyArray<AttachmentEntity> | SystemAttachmentError> {
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAttachments)
        .where(this.isOneOf(ids))
        .orderBy(systemAttachments.id)

      return rows.map((row) => new AttachmentEntity(row))
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_read_failed",
        "添付の取得に失敗しました",
        { cause },
      )
    }
  }

  /**
   * 紐付かないまま `threshold` より前に預かり、保全されていない添付を、古い順に返す。
   * 前に消せなかった添付は、失敗した時刻に預かったものとして並べるので、残りの添付の順番を塞がない。
   */
  async findStaleUnlinked(
    threshold: Date,
    limit: number,
    now: Date,
  ): Promise<ReadonlyArray<AttachmentEntity> | SystemAttachmentError> {
    try {
      const rows = await this.c.var.database
        .select()
        .from(systemAttachments)
        .where(
          and(
            inArray(systemAttachments.status, ["uploading", "pending", "erased"]),
            isNull(systemAttachments.linkedAt),
            lt(systemAttachments.createdAt, threshold),
            sql`NOT EXISTS (SELECT 1 FROM system_attachment_preservations preservation
              WHERE preservation.attachment_id = ${systemAttachments.id}
                AND ((preservation.kind = 'hold' AND preservation.released_at IS NULL)
                  OR (preservation.kind = 'retention' AND preservation.retain_until > ${now.getTime()})))`,
          ),
        )
        .orderBy(
          sql`coalesce(${systemAttachments.purgeFailedAt}, ${systemAttachments.createdAt})`,
          systemAttachments.id,
        )
        .limit(limit)

      return rows.map((row) => new AttachmentEntity(row))
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_scan_failed",
        "添付の走査に失敗しました",
        { cause },
      )
    }
  }

  /**
   * どの添付も読んだ時のままかを確かめる条件。並べるバッチに合わせて、止める文にして使う。件数によらず一つの文にする。
   */
  currentCondition(attachments: ReadonlyArray<AttachmentEntity>): SQL {
    const expected = JSON.stringify(
      attachments.map((attachment) => [
        attachment.id,
        ...watched.map((column) => attachment[column]),
      ]),
    )

    const changed = watched.map((column, index) => {
      return sql`${systemAttachments[column]} IS NOT json_extract(expected.value, ${`$[${index + 1}]`})`
    })

    return sql`NOT EXISTS (SELECT 1 FROM json_each(${expected}) expected
      LEFT JOIN ${systemAttachments} ON ${systemAttachments.id} = json_extract(expected.value, '$[0]')
      WHERE ${sql.join(changed, sql` OR `)})`
  }

  /** 添付を業務の記録に紐付ける文。読んだ時のままかは、同じバッチで先に並べる `currentCondition` が確かめる。 */
  prepareLink(ids: ReadonlyArray<string>, at: Date): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      this.c.var.database
        .update(systemAttachments)
        .set({ status: "linked", linkedAt: at })
        .where(this.isOneOf(ids)),
    )
  }

  /** 読んだ時のままの行だけを書き換える文。変わっていれば、並べたバッチごと止める。 */
  prepareSave(
    before: AttachmentEntity,
    after: AttachmentEntity,
  ): ReadonlyArray<D1PreparedStatement> {
    return [
      toD1Statement(
        this.c.env.DB,
        this.c.var.database
          .update(systemAttachments)
          .set({ ...after })
          .where(this.unchanged(before)),
      ),
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]
  }

  /** 預けた本人が今も有効なことを、同じバッチで確かめて保存する。`before` が無ければ予約する。 */
  async saveUpload(
    before: AttachmentEntity | null,
    after: AttachmentEntity,
  ): Promise<AttachmentEntity | ConflictError | SystemAttachmentError> {
    return this.write(
      [
        ...this.c.var.revisions.access.guards,
        ...(before === null
          ? [
              toD1Statement(
                this.c.env.DB,
                this.c.var.database.insert(systemAttachments).values({ ...after }),
              ),
            ]
          : this.prepareSave(before, after)),
        ...this.c.var.revisions.access.guards,
      ],
      after,
    )
  }

  /** HTTP からの掃除では、鍵の破棄と同時に管理の資格を照合する。定期の掃除と検査は内部で動く。 */
  async save(
    before: AttachmentEntity,
    after: AttachmentEntity,
    actor?: "administrator",
  ): Promise<AttachmentEntity | ConflictError | SystemAttachmentError> {
    const guards = actor === "administrator" ? this.c.var.revisions.access.guards : []

    return this.write([...guards, ...this.prepareSave(before, after), ...guards], after)
  }

  /** 消せなかった添付を、次の掃除で後へ回す。 */
  async postponePurge(id: string, at: Date): Promise<void> {
    try {
      await this.c.var.database
        .update(systemAttachments)
        .set({ purgeFailedAt: at })
        .where(and(eq(systemAttachments.id, id), isNull(systemAttachments.linkedAt)))
    } catch {
      // 印を残せなければ、次の掃除が同じ順番で試すだけで済む。
    }
  }

  /** 本体を消し終えた行を消し、この呼び出しが消したかを返す。応答が途切れたら、行が残っているかで決める。 */
  async delete(id: string): Promise<boolean | SystemAttachmentError> {
    try {
      const rows = await this.c.var.database
        .delete(systemAttachments)
        .where(
          and(
            eq(systemAttachments.id, id),
            eq(systemAttachments.status, "erased"),
            isNull(systemAttachments.linkedAt),
          ),
        )
        .returning({ id: systemAttachments.id })

      return rows.length > 0
    } catch (cause) {
      return (await this.findById(id)) === null
        ? true
        : new SystemAttachmentError(
            "unexpected",
            "attachment_delete_failed",
            "添付の削除に失敗しました",
            { cause },
          )
    }
  }

  /** 失敗の後に行が `after` のとおりなら、応答だけが途切れたものとして成功にする。 */
  private async write(
    statements: ReadonlyArray<D1PreparedStatement>,
    after: AttachmentEntity,
  ): Promise<AttachmentEntity | ConflictError | SystemAttachmentError> {
    try {
      await this.c.env.DB.batch([...statements])

      return after
    } catch (cause) {
      if (new AuthorizationRecheckFailureValue({ cause }).rejects("read")) {
        return new SystemAttachmentError(
          "unavailable",
          "attachment_access_changed",
          "添付の操作中に資格が変わりました",
          { cause },
        )
      }

      const saved = await this.findById(after.id)

      if (saved instanceof AttachmentEntity && saved.equals(after)) {
        return after
      }

      if (
        isAbortedByGuard(cause) ||
        (cause instanceof Error && cause.message.includes("attachment_preserved"))
      ) {
        return new ConflictError("添付の状態が先に変わりました", "attachment_changed", { cause })
      }

      return new SystemAttachmentError(
        "unexpected",
        "attachment_save_failed",
        "添付を保存できません",
        { cause },
      )
    }
  }

  private isOneOf(ids: ReadonlyArray<string>): SQL {
    return sql`${systemAttachments.id} IN (SELECT value FROM json_each(${JSON.stringify(ids)}))`
  }

  private unchanged(attachment: AttachmentEntity): SQL {
    return sql.join(
      columns.map((entry) => {
        return sql`${entry[1]} IS ${sql.param(Reflect.get(attachment, entry[0]), entry[1])}`
      }),
      sql` AND `,
    )
  }
}
