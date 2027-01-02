import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  whistleblowingReporterMessages as messages,
  whistleblowingRequestKeys as keys,
} from "@open-base/core/database/schema/whistleblowing/whistleblowing"
import { z } from "zod"
import { WhistleblowingAccessEventRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { WhistleblowingReportRepository } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 通報者が足した情報の中身。本文と、関係を申し出た人事の発令の識別子だけ。 */
type WhistleblowingReporterMessageContent = Readonly<{
  message: string | null
  personnel_action_ids: ReadonlyArray<string>
}>

const id = z.uuid().lowercase()

/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

/** 保存した情報を開いた後の形。 */
const contentSchema = z.strictObject({
  message: asGiven(5000).nullable(),
  personnel_action_ids: distinct(id, 10),
})

/** 足した情報の暗号文を結び付ける行。版は情報の番号。 */
const bindingOf = (reportId: string, sequence: number) => ({
  table: "whistleblowing_reporter_messages",
  id: reportId,
  revision: sequence,
})

/** 通報者が確認の番号で足した情報。追記だけで、受け付けた日だけを持つ。 */
export class WhistleblowingReporterMessageRepository {
  constructor(private readonly c: Context) {}

  /** 保存した情報を開く。中身はすべて暗号化して持ち、開けなければ失敗を返す。 */
  static async openMessage(
    contents: JsonSealer,
    reportId: string,
    sequence: number,
    contentJson: string,
  ): Promise<z.infer<typeof contentSchema> | Error> {
    const stored = JSON.parse(contentJson) as { sealed?: unknown }
    const opened = await contents.open(stored.sealed, bindingOf(reportId, sequence))

    if (opened instanceof Error) {
      return opened
    }

    const parsed = contentSchema.safeParse(opened)

    return parsed.success ? parsed.data : new Error("whistleblowing_reporter_message_invalid")
  }

  /** 通報に次に足す情報の番号。 */
  async nextSequence(reportId: string) {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT coalesce(max(sequence), 0) + 1 AS next FROM ${messages} WHERE report_id = ${reportId}`,
    ).first<{ next: number }>()

    return row?.next ?? 1
  }

  /**
   * 情報を一件足す。番号は読んだ次の番号で、追記の前に別の情報が足されていればtriggerが取り消して `message_conflict`
   * を返す。同じバッチで期限を過ぎた冪等キーを消し、冪等キーと監査の一行も足し、同じ冪等キーの同時の追加は一つだけが残り、もう一つは
   * `idempotency_conflict` を返す。中身を暗号化できなければ書かずに `whistleblowing_content_unavailable` を返す。
   */
  async append(
    input: {
      reportId: string
      sequence: number
      receivedOn: string
      content: WhistleblowingReporterMessageContent
      keySha256: string
      digest: string
      expiresOn: string
    },
    sealer: JsonSealer,
  ) {
    const sealed = await sealer.seal(
      { message: input.content.message, personnel_action_ids: input.content.personnel_action_ids },
      bindingOf(input.reportId, input.sequence),
    )

    if (sealed instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: sealed,
      })
    }

    try {
      await this.c.env.DB.batch([
        new WhistleblowingReportRepository(this.c).purgeExpiredKeys(input.receivedOn),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${messages} (report_id, sequence, received_on, content_json)
            VALUES (${input.reportId}, ${input.sequence}, ${input.receivedOn},
            ${JSON.stringify({ sealed })})`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${keys} (key_sha256, report_id, target, sequence, digest, expires_on)
            VALUES (${input.keySha256}, ${input.reportId}, 'message', ${input.sequence},
            ${input.digest}, ${input.expiresOn})`,
        ),
        new WhistleblowingAccessEventRepository(this.c).prepare({
          actor: "reporter",
          occurredOn: input.receivedOn,
          action: "message_added",
          reportId: input.reportId,
          records: [{ type: "reporter_message", id: input.reportId, revision: input.sequence }],
        }),
      ])

      return null
    } catch (error) {
      if (!(error instanceof Error)) {
        throw error
      }

      if (/UNIQUE constraint failed: whistleblowing_request_keys/i.test(error.message)) {
        return new ConflictError("idempotency_conflict", undefined, { cause: error })
      }

      if (
        /catalog_revision_conflict|UNIQUE constraint failed: whistleblowing_reporter_messages/i.test(
          error.message,
        )
      ) {
        return new ConflictError("message_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
