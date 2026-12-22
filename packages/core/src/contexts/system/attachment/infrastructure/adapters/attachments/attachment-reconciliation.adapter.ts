import { ATTACHMENT_RECONCILIATION_RECIPIENT_PERMISSIONS } from "@open-base/core/system/attachment/permissions"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { reconciliationJobs } from "@open-base/core/database/statements/system/delivery/reconciliation-jobs"
import { BuildPriorityNotification } from "@open-base/core/system/notification/interface/operations/build-priority-notification"
import { ListSystemPermissionHolderAccounts } from "@open-base/core/system/authorization/interface/queries/list-system-permission-holder-accounts"
import { z } from "zod"
import {
  ATTACHMENT_RECONCILIATION_JOB_NAME,
  ATTACHMENT_RECONCILIATION_LEASE_MILLISECONDS,
  ATTACHMENT_RECONCILIATION_NOTIFICATION_KIND,
  ATTACHMENT_RECONCILIATION_REPORTED_ID_LIMIT,
  ATTACHMENT_RECONCILIATION_SOURCE_TYPE,
} from "@open-base/core/system/attachment/lib/attachment-reconciliation"
import { AttachmentObjectAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment-object.adapter"

type OperationOptions = Readonly<{
  env: Readonly<{ DB: D1Database; ATTACHMENTS?: R2Bucket }>
  clock: () => Date
}>

type Input = Readonly<{ chunkSize: number; maxChunks: number }>

type AttachmentReconciliationOutcome =
  | Readonly<{ status: "busy" }>
  | Readonly<{
      status: "completed" | "failed"
      runId: string
      checked: number
      missingAttachmentIds: ReadonlyArray<string>
      nextCursor: string | null
      notifiedAccounts: number
    }>

const zRecordedCursor = z.object({ nextCursor: z.string().min(1).max(255).nullable() })

const ABORT_UNLESS_ONE_CHANGE = sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE abs(-9223372036854775808) END AS ok`

/**
 * 保存済みの添付行をid順に辿り、本体の実在を確認する。object storageの全件一覧は使わない。
 * 実行と結果はSystem batch jobへ記録し、次の位置は最後に進めた実行の記録から読む。
 * 確認に失敗したchunkでは位置を進めず、次の実行が同じ範囲を確認し直す。
 * 欠損と、成功から失敗へ変わった実行は、batch:viewまたはsystem:adminを持つAccountへ通知する。
 * 実行の完了、結果、通知は同じbatchで確定し、別の実行が先に閉じた記録へ結果を書かない。
 */
export class AttachmentReconciliationAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async run(
    options: OperationOptions,
    input: Input,
  ): Promise<AttachmentReconciliationOutcome | Error> {
    if (!isBoundedInteger(input.chunkSize, 1, 500) || !isBoundedInteger(input.maxChunks, 1, 100)) {
      return new Error("attachment reconciliation limits are invalid")
    }

    if (options.env.ATTACHMENTS === undefined) {
      return new Error("attachment reconciliation requires attachment storage")
    }

    try {
      const startedAt = options.clock()
      const runId = this.c.var.uuid()
      const started = await this.start(runId, startedAt)

      if (!started) {
        return { status: "busy" }
      }

      const previous = await this.previous(runId)
      let cursor = previous.cursor
      const objects = new AttachmentObjectAdapter(this.c).forStorage(options)
      const missing: string[] = []
      let checked = 0
      let failed = false

      for (let chunk = 0; chunk < input.maxChunks && !failed; chunk++) {
        const rows = await toD1Statement(
          this.c.env.DB,
          sql`SELECT id, object_key AS objectKey FROM system_attachments
           WHERE status IN ('pending', 'linked') AND (${cursor} IS NULL OR id > ${cursor})
           ORDER BY id LIMIT ${input.chunkSize}`,
        ).all<{ id: string; objectKey: string }>()

        for (const row of rows.results) {
          if (row.objectKey !== `att/${row.id}`) {
            missing.push(row.id)

            continue
          }

          const exists = await objects.exists(row.objectKey)

          if (exists instanceof Error) {
            failed = true

            break
          }

          checked += 1

          if (!exists) {
            missing.push(row.id)
          }
        }

        if (failed) {
          break
        }

        const last = rows.results.at(-1)

        // 末尾まで辿ったら先頭へ戻し、次の実行が一巡目から確認する。
        cursor = rows.results.length < input.chunkSize || last === undefined ? null : last.id

        if (cursor === null) {
          break
        }
      }

      const finishedAt = options.clock()
      const status = failed ? "failed" : "completed"
      const notify = missing.length > 0 || (failed && previous.status !== "failed")
      const recipients = notify ? await this.recipients() : []

      if (recipients instanceof Error) {
        return recipients
      }

      const reported = missing.slice(0, ATTACHMENT_RECONCILIATION_REPORTED_ID_LIMIT)

      const notification =
        recipients.length === 0
          ? []
          : this.prepareNotification({
              runId,
              at: finishedAt,
              title: failed ? "添付本体の照合が失敗しました" : "添付本体の欠損を検出しました",
              body: notificationBody(missing.length, reported, failed),
              recipients,
            })

      if (notification instanceof Error) {
        return notification
      }

      const message = JSON.stringify({
        checked,
        missingCount: missing.length,
        missingAttachmentIds: reported,
        nextCursor: cursor,
        failure: failed ? "attachment_head_failed" : null,
        notifiedAccounts: recipients.length,
      })

      await this.c.env.DB.batch([
        toD1Statement(
          this.c.env.DB,
          reconciliationJobs.finishReconciliation({
            id: runId,
            status,
            finishedAt: finishedAt.getTime(),
            message,
          }),
        ),
        toD1Statement(this.c.env.DB, ABORT_UNLESS_ONE_CHANGE),
        ...notification,
      ])

      return {
        status,
        runId,
        checked,
        missingAttachmentIds: missing,
        nextCursor: cursor,
        notifiedAccounts: recipients.length,
      }
    } catch (cause) {
      return new Error("attachment reconciliation failed", { cause })
    }
  }

  /** 期限を過ぎた実行を失敗として閉じ、実行中の記録が無い場合だけ新しい実行を始める。 */
  private async start(runId: string, at: Date): Promise<boolean> {
    await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        reconciliationJobs.failReconciliation({
          name: ATTACHMENT_RECONCILIATION_JOB_NAME,
          finishedAt: at.getTime(),
          message: JSON.stringify({ failure: "lease_expired" }),
          startedBefore: at.getTime() - ATTACHMENT_RECONCILIATION_LEASE_MILLISECONDS,
        }),
      ),
      toD1Statement(
        this.c.env.DB,
        reconciliationJobs.startReconciliation({
          id: runId,
          name: ATTACHMENT_RECONCILIATION_JOB_NAME,
          startedAt: at.getTime(),
        }),
      ),
    ])

    // batchの件数表示に頼らず、この実行の記録が保存されたかを読んで判定する。
    const own = await toD1Statement(
      this.c.env.DB,
      sql`SELECT 1 AS found FROM system_batch_jobs WHERE id = ${runId}`,
    ).first<number>("found")

    return own === 1
  }

  /** 直前に終わった実行の状態と、位置を記録した最後の実行の次の位置を読む。 */
  private async previous(
    runId: string,
  ): Promise<Readonly<{ status: "completed" | "failed" | null; cursor: string | null }>> {
    const batch2 = await this.c.env.DB.batch<{ status?: string; message?: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT status FROM system_batch_jobs
         WHERE name = ${ATTACHMENT_RECONCILIATION_JOB_NAME} AND id <> ${runId} AND status IN ('completed', 'failed')
         ORDER BY finished_at DESC, rowid DESC LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT message FROM system_batch_jobs
         WHERE name = ${ATTACHMENT_RECONCILIATION_JOB_NAME} AND id <> ${runId} AND status IN ('completed', 'failed')
           AND json_valid(message) AND json_type(message, '$.nextCursor') IS NOT NULL
         ORDER BY finished_at DESC, rowid DESC LIMIT 1`,
      ),
    ])

    const last = batch2[0]
    const recorded = batch2[1]
    const status = last?.results[0]?.status
    const message = recorded?.results[0]?.message
    // 記録が読めない場合は先頭から確認し直す。確認を飛ばす方向へは倒さない。
    const parsed = message === undefined ? null : zRecordedCursor.safeParse(safeJson(message))

    return {
      status: status === "completed" || status === "failed" ? status : null,
      cursor: parsed?.success === true ? parsed.data.nextCursor : null,
    }
  }

  private prepareNotification(
    input: Readonly<{
      runId: string
      at: Date
      title: string
      body: string
      recipients: ReadonlyArray<string>
    }>,
  ): ReadonlyArray<D1PreparedStatement> | Error {
    return new BuildPriorityNotification(this.c).execute({
      ...input,
      kind: ATTACHMENT_RECONCILIATION_NOTIFICATION_KIND,
      source: { type: ATTACHMENT_RECONCILIATION_SOURCE_TYPE, id: input.runId },
      publicationKey: ATTACHMENT_RECONCILIATION_JOB_NAME + ":" + input.runId,
    })
  }

  private async recipients(): Promise<ReadonlyArray<string> | Error> {
    const holders = new Set<string>()

    for (const permissionKey of ATTACHMENT_RECONCILIATION_RECIPIENT_PERMISSIONS) {
      const accounts = await new ListSystemPermissionHolderAccounts(this.c).list({
        permissionKey,
        resource: null,
      })

      if (accounts instanceof Error) {
        return accounts
      }

      for (const account of accounts) {
        holders.add(account)
      }
    }

    return [...holders].sort()
  }
}

function notificationBody(
  missingCount: number,
  reported: ReadonlyArray<string>,
  failed: boolean,
): string {
  const parts: string[] = []
  if (failed) {
    parts.push("添付本体の存在確認に失敗したため、照合を途中で止めました。")
  }
  if (missingCount > 0) {
    const rest = missingCount - reported.length
    parts.push(
      `本体が見つからない添付: ${missingCount}件（${reported.join(", ")}${rest > 0 ? ` ほか${rest}件` : ""}）`,
    )
  }
  return parts.join("\n")
}

function isBoundedInteger(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
