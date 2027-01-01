import { backup, DatabaseSync } from "node:sqlite"
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { expect, test } from "vitest"
import { verifyRestoration } from "./verify-restoration"

test("空の別ディレクトリへ全移行を適用した台帳と添付を戻し、件数の同じ改変、失効と破棄の巻き戻りも検出する", async () => {
  const root = mkdtempSync(join(tmpdir(), "restore-"))
  try {
    const expected = join(root, "before")
    const restored = join(root, "after")
    const ledgerPath = join(root, "erased.jsonl")
    const controlPath = join(root, "controls.json")
    const input = { expected, restored, ledgerPath, controlPath }
    const check = () => verifyRestoration(input)
    for (const path of [expected, restored]) {
      mkdirSync(join(path, "att"), { recursive: true })
    }
    const id = crypto.randomUUID()
    const account = "aaba521f-cd78-42b0-adc6-3a13e015bcb2"
    const delegation = crypto.randomUUID()
    const linked = [crypto.randomUUID(), crypto.randomUUID()]
    const revoked = [crypto.randomUUID(), crypto.randomUUID()]
    const source = new DatabaseSync(join(expected, "database.sqlite"))
    try {
      const migrations = resolve(import.meta.dirname, "../../packages/core/migrations")
      for (const file of readdirSync(migrations)
        .filter((name) => name.endsWith(".sql"))
        .sort()) {
        source.exec(`BEGIN;${readFileSync(join(migrations, file), "utf8")};COMMIT;`)
      }
      source
        .prepare(
          "INSERT INTO system_accounts(id,status,created_at,updated_at) VALUES(?,'active',1,1)",
        )
        .run(account)
      const delegate = crypto.randomUUID()
      source
        .prepare(
          "INSERT INTO system_accounts(id,status,created_at,updated_at) VALUES(?,'active',1,1)",
        )
        .run(delegate)
      source
        .prepare(
          "INSERT INTO system_delegations(id,delegator_account_id,delegate_account_id,starts_at,ends_at,created_at) VALUES(?,?,?,1,?,1)",
        )
        .run(delegation, account, delegate, Date.parse("2026-04-02T00:00:00Z"))
      source
        .prepare(`INSERT INTO system_attachments
        (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,
         wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at,scan_state,scanned_at)
        VALUES(?,?,?,'pending','application/octet-stream',3,'receipt',?,'test','iv','iv',1,1,'clean',1)`)
        .run(id, account, "att/" + id, "0".repeat(64))
      const role = crypto.randomUUID()
      source
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?, 'custom:example','custom','Test',0,0)",
        )
        .run(role)
      for (const pair of [revoked, linked]) {
        const revokedAt = pair === revoked ? 2 : null
        source
          .prepare(
            "INSERT INTO system_role_bindings(id,account_id,role_id,created_at,revoked_at) VALUES(?,?,?,1,?)",
          )
          .run(pair[0]!, account, role, revokedAt)
        source
          .prepare(
            "INSERT INTO system_group_role_bindings(id,group_id,role_id,created_at,revoked_at) VALUES(?,'unit',?,1,?)",
          )
          .run(pair[1]!, role, revokedAt)
      }
      source.exec("CREATE TABLE amounts (amount INTEGER); INSERT INTO amounts VALUES(123)")
      await backup(source, join(restored, "database.sqlite"))
    } finally {
      source.close()
    }
    const policy = {
      suspended_accounts: [],
      revoked_delegations: [],
      revoked_role_bindings: [],
      recovery_point: "2026-04-01T00:00:00Z",
      interrupted_at: "2026-04-01T00:02:00Z",
      restored_at: "2026-04-01T00:12:00Z",
      max_data_loss_seconds: 120,
      max_downtime_seconds: 600,
    }
    const controls = (changes: Record<string, unknown> = {}) =>
      writeFileSync(controlPath, JSON.stringify({ ...policy, ...changes }))
    controls()
    writeFileSync(ledgerPath, "")
    writeFileSync(join(expected, "att", id), "123")
    const target = join(restored, "att", id)
    await expect(check()).rejects.toThrow()
    copyFileSync(join(expected, "att", id), target)
    await expect(check()).resolves.toMatchObject({
      attachments: 1,
      data_loss_seconds: 120,
      downtime_seconds: 600,
    })
    await expect(verifyRestoration({ ...input, restored: expected })).rejects.toThrow(
      "independent_files_required",
    )
    writeFileSync(target, "321")
    await expect(check()).rejects.toThrow("attachment_mismatch")
    writeFileSync(target, "123")
    controls({ max_data_loss_seconds: 119 })
    await expect(check()).rejects.toThrow("recovery_objective_missed")
    controls({ max_downtime_seconds: 599 })
    await expect(check()).rejects.toThrow("recovery_objective_missed")
    controls({ revoked_role_bindings: revoked })
    await expect(check()).resolves.toMatchObject({ attachments: 1 })
    for (const binding of linked) {
      controls({ revoked_role_bindings: [binding] })
      await expect(check()).rejects.toThrow("access_restored")
    }
    controls({ revoked_delegations: [delegation] })
    await expect(check()).rejects.toThrow("access_restored")
    controls({ revoked_delegations: ["123"] })
    await expect(check()).rejects.toThrow()
    controls({ suspended_accounts: [account.toUpperCase()] })
    await expect(check()).rejects.toThrow()
    controls({ suspended_accounts: [account] })
    await expect(check()).rejects.toThrow("access_restored")
    controls()
    writeFileSync(
      ledgerPath,
      JSON.stringify({
        eventId: crypto.randomUUID(),
        requestId: crypto.randomUUID(),
        occurredAt: policy.interrupted_at,
        erasedAt: policy.interrupted_at,
        attachmentIds: [id],
      }),
    )
    await expect(check()).rejects.toThrow("erasure_not_reapplied")
    writeFileSync(ledgerPath, "")
    const copy = new DatabaseSync(join(restored, "database.sqlite"))
    copy.exec("UPDATE amounts SET amount=124")
    copy.close()
    await expect(check()).rejects.toThrow("snapshot_mismatch")
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
