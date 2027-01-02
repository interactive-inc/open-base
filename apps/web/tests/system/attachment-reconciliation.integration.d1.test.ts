import { createContext } from "@open-base/core/lib/database/create-context"
import { ReconcileAttachments } from "@open-base/core/attachment/attachment/interface/queries/reconcile-attachments"
import { runScheduledAttachmentReconciliation } from "@/api/scheduled/run-attachment-reconciliation"
import { describe, expect, test } from "vitest"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { testAccountId, testDerivedId } from "@tests/system/system-test-id.test-support"

const viewer = testAccountId("reconcile_viewer")
const root = testAccountId("reconcile_root")
const member = testAccountId("reconcile_member")

function attachmentId(index: number): string {
  return `01900060-0000-7000-8000-${String(index).padStart(12, "0")}`
}

async function createFixture(count: number) {
  const db = await createLocalD1Database()
  const bucket = new SystemAttachmentTestBucket()
  let now = new Date("2026-09-01T00:00:00.000Z")
  const statements = [viewer, root, member].map((id) =>
    db
      .prepare(
        "INSERT INTO system_accounts (id, status, token_version, created_at, updated_at) VALUES (?1, 'active', 0, 0, 0)",
      )
      .bind(id),
  )
  for (const [account, permission] of [
    [viewer, "batch:view"],
    [root, "system:admin"],
    [member, "audit:read"],
  ] as const) {
    const roleId = testDerivedId("reconcile_role", permission)
    statements.push(
      db
        .prepare(
          "INSERT INTO system_iam_roles (id, key, kind, name, created_at, updated_at) VALUES (?1, ?2, 'custom', 'Role', 0, 0)",
        )
        .bind(roleId, `test:${permission.replace(":", "-")}`),
      db
        .prepare(
          "INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES (?1, ?2)",
        )
        .bind(roleId, permission),
      db
        .prepare(
          "INSERT INTO system_role_bindings (id, account_id, role_id, created_at) VALUES (?1, ?2, ?3, 0)",
        )
        .bind(testDerivedId("reconcile_binding", permission), account, roleId),
    )
  }
  for (let index = 1; index <= count; index++) {
    const id = attachmentId(index)
    statements.push(
      db
        .prepare(
          `INSERT INTO system_attachments
           (id, owner_account_id, object_key, status, content_type, byte_size, file_name,
            plaintext_sha256, wrapped_dek, wrapped_dek_iv, content_iv, kek_version, created_at, linked_at)
           VALUES (?1, ?2, ?3, 'linked', 'application/pdf', 1, 'file.pdf', ?4, 'w', 'wi', 'ci', 1, 0, 0)`,
        )
        .bind(id, member, `att/${id}`, "a".repeat(64)),
    )
    await bucket.put(`att/${id}`, new Uint8Array([index]))
  }
  await db.batch(statements)

  const run = async (storage: SystemAttachmentTestBucket | R2Bucket = bucket) => {
    const outcomes = await runScheduledAttachmentReconciliation({
      env: {
        DB: db,
        ATTACHMENTS: storage as unknown as R2Bucket,
        ATTACHMENT_RECONCILE_SCHEDULE_ENABLED: "true",
      },
      clock: () => now,
    })
    return outcomes instanceof Error ? outcomes : outcomes[0]
  }
  const reconcile = (cursor: string | null, chunkSize: number, maxChunks: number) =>
    new ReconcileAttachments(createContext(db)).execute({
      storage: { env: { ATTACHMENTS: bucket as unknown as R2Bucket } },
      cursor,
      chunkSize,
      maxChunks,
    })
  /** 前の実行が残した位置。 */
  const recordCursor = (nextCursor: string | null) =>
    db
      .prepare(
        "INSERT INTO system_batch_jobs (id, name, status, started_at, finished_at, message) VALUES (?1, 'system.attachment.reconciliation', 'completed', ?2, ?2, ?3)",
      )
      .bind(crypto.randomUUID(), now.getTime() - 1_000, JSON.stringify({ nextCursor }))
      .run()
  const advance = (milliseconds: number) => {
    now = new Date(now.getTime() + milliseconds)
  }
  const jobs = async () =>
    (
      await db
        .prepare(
          "SELECT status, message FROM system_batch_jobs WHERE name = 'system.attachment.reconciliation' ORDER BY rowid",
        )
        .all<{ status: string; message: string | null }>()
    ).results.map((row) => ({
      status: row.status,
      message: row.message === null ? null : JSON.parse(row.message),
    }))
  const deliveries = async () =>
    (
      await db
        .prepare(
          `SELECT delivery.recipient_account_id AS recipient, message.title, message.body, message.kind
           FROM system_notification_deliveries delivery
           INNER JOIN system_notification_messages message ON message.id = delivery.message_id
           ORDER BY message.created_at, delivery.recipient_account_id`,
        )
        .all<{ recipient: string; title: string; body: string; kind: string }>()
    ).results
  return { db, bucket, run, reconcile, recordCursor, advance, jobs, deliveries }
}

describe("System attachment reconciliation", () => {
  test("添付行をid順にchunkで辿り、次に始める位置を返す", async () => {
    const f = await createFixture(5)

    expect(await f.reconcile(null, 2, 1)).toEqual({
      checked: 2,
      missingAttachmentIds: [],
      nextCursor: attachmentId(2),
      failure: null,
    })
    expect(await f.reconcile(attachmentId(2), 2, 5)).toMatchObject({ checked: 3, nextCursor: null })
  })

  test("記録した位置から続け、一巡したら先頭から確認し直す", async () => {
    const f = await createFixture(5)
    await f.recordCursor(attachmentId(2))

    expect(await f.run()).toMatchObject({ status: "completed", checked: 3, nextCursor: null })
    f.advance(1_000)
    expect(await f.run()).toMatchObject({ status: "completed", checked: 5, nextCursor: null })
    expect((await f.jobs()).map((job) => [job.status, job.message.checked])).toEqual([
      ["completed", undefined],
      ["completed", 3],
      ["completed", 5],
    ])
    expect(await f.deliveries()).toEqual([])
  })

  test("本体の欠損と規約外のkeyを記録し、batch:viewとsystem:adminを持つAccountだけへ通知する", async () => {
    const f = await createFixture(3)
    await f.bucket.delete(`att/${attachmentId(2)}`)
    await f.db
      .prepare("UPDATE system_attachments SET object_key = 'att/other-key' WHERE id = ?1")
      .bind(attachmentId(3))
      .run()

    expect(await f.run()).toMatchObject({
      status: "completed",
      missingAttachmentIds: [attachmentId(2), attachmentId(3)],
      notifiedAccounts: 2,
    })
    expect((await f.jobs())[0]?.message).toMatchObject({
      missingCount: 2,
      missingAttachmentIds: [attachmentId(2), attachmentId(3)],
      notifiedAccounts: 2,
      failure: null,
    })
    const delivered = await f.deliveries()
    expect(delivered.map((row) => row.recipient)).toEqual([root, viewer].sort())
    expect(delivered[0]).toMatchObject({
      kind: "system:attachment.reconciliation",
      title: "添付本体の欠損を検出しました",
    })
    expect(delivered[0]?.body).toContain(attachmentId(2))
  })

  test("存在確認に失敗したchunkでは位置を進めず、失敗へ変わった時だけ通知する", async () => {
    const f = await createFixture(4)
    await f.recordCursor(attachmentId(2))
    const failing = {
      head: async () => {
        throw new Error("storage unavailable")
      },
    } as unknown as R2Bucket

    expect(await f.run(failing)).toMatchObject({
      status: "failed",
      checked: 0,
      nextCursor: attachmentId(2),
      notifiedAccounts: 2,
    })
    expect((await f.jobs()).at(-1)?.message).toMatchObject({ failure: "attachment_head_failed" })
    f.advance(1_000)
    expect(await f.run(failing)).toMatchObject({ status: "failed", notifiedAccounts: 0 })
    f.advance(1_000)
    // 失敗した実行の位置から再開する。
    expect(await f.run()).toMatchObject({ status: "completed", checked: 2, nextCursor: null })
    expect((await f.deliveries()).map((row) => row.title)).toEqual([
      "添付本体の照合が失敗しました",
      "添付本体の照合が失敗しました",
    ])
  })

  test("実行中の記録があれば始めず、期限を過ぎた実行は失敗として閉じてから始める", async () => {
    const f = await createFixture(1)
    await f.db
      .prepare(
        "INSERT INTO system_batch_jobs (id, name, status, started_at) VALUES (?1, 'system.attachment.reconciliation', 'running', ?2)",
      )
      .bind("0f6c8d8e-1a8b-4c3a-9a55-7a1f6f3b2c10", new Date("2026-09-01T00:00:00.000Z").getTime())
      .run()

    expect(await f.run()).toEqual({ status: "busy" })
    f.advance(15 * 60 * 1000)
    expect(await f.run()).toMatchObject({ status: "completed", checked: 1 })
    expect((await f.jobs()).map((job) => [job.status, job.message?.failure ?? null])).toEqual([
      ["failed", "lease_expired"],
      ["completed", null],
    ])
  })

  test("保存先が無い配備と、有効にしていない配備では実行を記録しない", async () => {
    const f = await createFixture(1)
    const start = (enabled: string) =>
      runScheduledAttachmentReconciliation({
        env: { DB: f.db, ATTACHMENT_RECONCILE_SCHEDULE_ENABLED: enabled },
        clock: () => new Date(),
      })

    expect(await start("true")).toBeInstanceOf(Error)
    expect(await start("yes")).toBeInstanceOf(Error)
    expect(await start("false")).toEqual([])
    expect(await f.jobs()).toEqual([])
  })
})
