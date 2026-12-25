import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql, type SQL } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { AttachmentErasureRequestValue } from "@open-base/core/system/attachment/domain/values/attachment-erasure-request.value"

/** 破棄範囲を今の保存状態で解決した結果。保全中の添付は破棄対象へ入れない。 */
type AttachmentErasureTargets = Readonly<{
  erasable: ReadonlyArray<string>
  preserved: ReadonlyArray<string>
  erased: ReadonlyArray<string>
}>

type TargetRow = Readonly<{ id: string; erased: number; preserved: number }>

function preservedCondition(at: number): SQL {
  return sql`EXISTS (
  SELECT 1 FROM system_attachment_preservations preservation
  WHERE preservation.attachment_id = attachment.id
    AND ((preservation.kind = 'hold' AND preservation.released_at IS NULL)
      OR (preservation.kind = 'retention' AND preservation.retain_until > ${at}))
)`
}

/**
 * D1の添付行から包んだDEKを消し、`erased` へ移す。本体とメタデータの行は残し、
 * 業務記録からの参照と監査の対象を保つ。保全中の添付はDBのtriggerも破棄を拒否する。
 */
export class AttachmentKeyDestructionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findTargets(
    scope: AttachmentErasureRequestValue["body"]["scope"],
    at: Date,
  ): Promise<AttachmentErasureTargets | Error> {
    try {
      const target =
        scope.kind === "attachment"
          ? sql`attachment.id = ${scope.attachmentId}`
          : sql`attachment.owner_account_id = ${scope.accountId}`

      const rows = await toD1Statement(
        this.c.env.DB,
        sql`SELECT attachment.id AS id,
                CASE WHEN attachment.wrapped_dek IS NULL THEN 1 ELSE 0 END AS erased,
                CASE WHEN ${preservedCondition(at.getTime())} THEN 1 ELSE 0 END AS preserved
         FROM system_attachments attachment
         WHERE ${target}
         ORDER BY attachment.id
         LIMIT 1001`,
      ).all<TargetRow>()

      if (rows.results.length > 1000) {
        return new Error("too many attachments for one erasure")
      }

      return {
        erasable: rows.results
          .filter((row) => row.erased === 0 && row.preserved === 0)
          .map((row) => row.id),
        preserved: rows.results
          .filter((row) => row.erased === 0 && row.preserved === 1)
          .map((row) => row.id),
        erased: rows.results.filter((row) => row.erased === 1).map((row) => row.id),
      }
    } catch (cause) {
      return new Error("failed to resolve attachment erasure targets", { cause })
    }
  }

  /** 対象の包んだDEKを消し、同じbatchの中で全対象が消去済みになったことを確かめる。 */
  prepareDestroy(
    input: Readonly<{ attachmentIds: ReadonlyArray<string>; erasedAt: Date }>,
  ): ReadonlyArray<D1PreparedStatement> {
    const ids = JSON.stringify(input.attachmentIds)

    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_attachments
         SET status = 'erased', wrapped_dek = NULL, wrapped_dek_iv = NULL, erased_at = ${input.erasedAt.getTime()}
         WHERE id IN (SELECT value FROM json_each(${ids})) AND wrapped_dek IS NOT NULL`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN
           (SELECT count(*) FROM system_attachments
            WHERE id IN (SELECT value FROM json_each(${ids}))
              AND status = 'erased' AND wrapped_dek IS NULL AND wrapped_dek_iv IS NULL) = json_array_length(${ids})
         THEN 1 ELSE json_extract('{}', 'attachment_key_destruction_incomplete') END AS ok`,
      ),
    ]
  }
}
