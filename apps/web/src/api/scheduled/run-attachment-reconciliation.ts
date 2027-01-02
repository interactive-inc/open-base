import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { createContext } from "@open-base/core/lib/database/create-context"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReconcileAttachments } from "@open-base/core/attachment/attachment/interface/queries/reconcile-attachments"
import { ListSystemPermissionHolderAccounts } from "@open-base/core/access/authorization/interface/queries/list-system-permission-holder-accounts"
import { SystemBatchJobRunAdapter } from "@open-base/core/messaging/delivery/infrastructure/adapters/system-batch-job-run.adapter"
import { PrepareSystemNotification } from "@open-base/core/messaging/notification/interface/operations/prepare-system-notification"
import { z } from "zod"
import type { Bindings } from "@/bindings"

/** 照合の実行をSystem batch jobへ残す名前。 */
const JOB_NAME = "system.attachment.reconciliation"

/** 終わらないまま残った実行を閉じ、次の実行を始められるようにするまでの時間。 */
const LEASE_MILLISECONDS = 15 * 60 * 1000

/** 一回の定期起動で確認する添付の量。残りは記録した位置から次回の起動が続ける。 */
const LIMITS = { chunkSize: 100, maxChunks: 10 } as const

/** 欠損と失敗を知らせる相手が持つpermission。global割当だけを対象にする。 */
const RECIPIENT_PERMISSIONS = ["batch:view", "system:admin"] as const

/** 実行の記録と通知に載せる欠損した添付のIDの上限。件数は別に全数を記録する。 */
const REPORTED_ID_LIMIT = 100

const zRecorded = z.object({ nextCursor: z.string().min(1).max(255).nullable() })

/**
 * 添付本体の実在照合を定期起動から実行する。
 * `ATTACHMENT_RECONCILE_SCHEDULE_ENABLED="true"` と添付の保存先がある配備だけで動く。
 * 欠損と、成功から失敗へ変わった実行を知らせる。実行の結果と通知は同じバッチで残し、先に閉じた記録へは書かない。
 */
export async function runScheduledAttachmentReconciliation(
  input: Readonly<{
    env: Pick<Bindings, "DB" | "ATTACHMENTS" | "ATTACHMENT_RECONCILE_SCHEDULE_ENABLED">
    clock: () => Date
  }>,
) {
  const enabled = input.env.ATTACHMENT_RECONCILE_SCHEDULE_ENABLED
  if (enabled === undefined || enabled === "" || enabled === "false") {
    return []
  }
  if (enabled !== "true") {
    return new Error("attachment reconciliation schedule configuration is invalid")
  }
  if (input.env.ATTACHMENTS === undefined) {
    return new Error("attachment reconciliation requires attachment storage")
  }

  const c = createContext(input)
  const jobs = new SystemBatchJobRunAdapter(c)
  try {
    const job = await jobs.start({
      name: JOB_NAME,
      at: input.clock(),
      leaseMilliseconds: LEASE_MILLISECONDS,
    })
    if (job === null) {
      return [{ status: "busy" as const }]
    }

    const result = await new ReconcileAttachments(c).execute({
      storage: input,
      cursor: recordedCursor(job.previous?.message),
      ...LIMITS,
    })
    if (result instanceof Error) {
      return result
    }

    const at = input.clock()
    const status = result.failure === null ? ("completed" as const) : ("failed" as const)
    const reported = result.missingAttachmentIds.slice(0, REPORTED_ID_LIMIT)
    const notify =
      result.missingAttachmentIds.length > 0 ||
      (status === "failed" && job.previous?.status !== "failed")
    const recipients = notify ? await listRecipients(c) : []
    const notification =
      recipients.length === 0
        ? []
        : new PrepareSystemNotification(c).execute({
            recipientAccountIds: recipients,
            kind: "system:attachment.reconciliation",
            title:
              status === "failed" ? "添付本体の照合が失敗しました" : "添付本体の欠損を検出しました",
            body: notificationBody(result.missingAttachmentIds.length, reported, status),
            source: { type: "system:batch-job", id: job.id },
            priority: "high",
            publicationKey: `${JOB_NAME}:${job.id}`,
            createdAt: at,
          })
    if (notification instanceof Error) {
      return notification
    }

    await c.env.DB.batch([
      ...jobs.prepareFinish({
        id: job.id,
        status,
        at,
        message: JSON.stringify({
          checked: result.checked,
          missingCount: result.missingAttachmentIds.length,
          missingAttachmentIds: reported,
          nextCursor: result.nextCursor,
          failure: result.failure?.code ?? null,
          notifiedAccounts: recipients.length,
        }),
      }),
      ...notification.map((statement) => toD1Statement(c.env.DB, statement)),
    ])

    return [{ status, ...result, notifiedAccounts: recipients.length }]
  } catch (cause) {
    return new Error("attachment reconciliation failed", { cause })
  }
}

/** 前の実行が残した位置。読めなければ先頭から確かめ直し、確かめを飛ばさない。 */
function recordedCursor(message: string | undefined): string | null {
  try {
    return zRecorded.parse(JSON.parse(message ?? "null")).nextCursor
  } catch {
    return null
  }
}

async function listRecipients(c: Context): Promise<ReadonlyArray<string>> {
  const holders = new Set<string>()
  for (const permissionKey of RECIPIENT_PERMISSIONS) {
    const accounts = await new ListSystemPermissionHolderAccounts(c).list({
      permissionKey,
      resource: null,
    })
    if (accounts instanceof Error) {
      throw accounts
    }
    for (const account of accounts) {
      holders.add(account)
    }
  }
  return [...holders].sort()
}

function notificationBody(
  missingCount: number,
  reported: ReadonlyArray<string>,
  status: "completed" | "failed",
): string {
  const rest = missingCount - reported.length
  return [
    ...(status === "failed" ? ["添付本体の存在確認に失敗したため、照合を途中で止めました。"] : []),
    ...(missingCount > 0
      ? [
          `本体が見つからない添付: ${missingCount}件（${reported.join(", ")}${rest > 0 ? ` ほか${rest}件` : ""}）`,
        ]
      : []),
  ].join("\n")
}
