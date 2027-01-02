import { systemAttachments } from "@open-base/core/database/schema/attachment/attachment"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { AttachmentObjectAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-object.adapter"
import { and, gt, inArray } from "drizzle-orm"

type Props = Readonly<{
  /** 配備の添付の保存先。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket }> }>
  /** 前の照合が返した位置。null なら先頭から確かめる。 */
  cursor: string | null
  chunkSize: number
  maxChunks: number
}>

type Result = Readonly<{
  checked: number
  missingAttachmentIds: ReadonlyArray<string>
  /** 次の照合を始める位置。末尾まで確かめたら null。 */
  nextCursor: string | null
  /** 途中で止めた理由。止めたchunkは確かめていないものとして、位置を進めない。 */
  failure: SystemAttachmentError | null
}>

/**
 * 保存済みの添付の行をid順に辿り、本体が保存先にあるかを確かめて結果だけを返す。位置と結果の記録、知らせる相手は
 * 呼ぶ側が決める。保存先の全件の一覧は使わない。
 */
export class ReconcileAttachments {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<Result | SystemAttachmentError> {
    const objects = new AttachmentObjectAdapter(this.c)
    const missing: string[] = []
    let checked = 0
    let cursor = props.cursor

    for (let chunk = 0; chunk < props.maxChunks; chunk++) {
      const rows = await this.readAfter(cursor, props.chunkSize)

      if (rows instanceof Error) {
        return rows
      }

      for (const row of rows) {
        // 規約と違うキーの本体は、保存先を見ずに欠損とする。
        const exists =
          row.objectKey === `att/${row.id}` && (await objects.exists(props.storage, row.objectKey))

        if (exists instanceof SystemAttachmentError) {
          return { checked, missingAttachmentIds: missing, nextCursor: cursor, failure: exists }
        }

        checked += 1

        if (!exists) {
          missing.push(row.id)
        }
      }

      const last = rows.at(-1)

      if (rows.length < props.chunkSize || last === undefined) {
        cursor = null

        break
      }

      cursor = last.id
    }

    return { checked, missingAttachmentIds: missing, nextCursor: cursor, failure: null }
  }

  private async readAfter(cursor: string | null, limit: number) {
    try {
      return await this.c.var.database
        .select({ id: systemAttachments.id, objectKey: systemAttachments.objectKey })
        .from(systemAttachments)
        .where(
          and(
            inArray(systemAttachments.status, ["pending", "linked"]),
            cursor === null ? undefined : gt(systemAttachments.id, cursor),
          ),
        )
        .orderBy(systemAttachments.id)
        .limit(limit)
    } catch (cause) {
      return new SystemAttachmentError(
        "unexpected",
        "attachment_reconcile_failed",
        "添付の照合の対象を取得できませんでした",
        { cause },
      )
    }
  }
}
