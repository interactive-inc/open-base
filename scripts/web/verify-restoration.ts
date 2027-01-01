import { createHash } from "node:crypto"
import { createReadStream, lstatSync, readFileSync, statSync } from "node:fs"
import { join } from "node:path"
import { DatabaseSync } from "node:sqlite"
import { z } from "zod"
import { ATTACHMENT_OBJECT_KEY } from "./attachment-object-storage"
import { readLedger } from "./attachment-erasure-ledger"

/** 復旧した側だけでは、古いバックアップに戻った権限や破棄済みの鍵を検出できない。別保管の記録を必須にする。 */
const controls = z.strictObject({
  suspended_accounts: z.array(z.uuid().lowercase()),
  revoked_delegations: z.array(z.uuid().lowercase()),
  revoked_role_bindings: z.array(z.uuid().lowercase()),
  recovery_point: z.iso.datetime(),
  interrupted_at: z.iso.datetime(),
  restored_at: z.iso.datetime(),
  max_data_loss_seconds: z.int().nonnegative(),
  max_downtime_seconds: z.int().nonnegative(),
})

function independentFiles(first: string, second: string) {
  const a = lstatSync(first, { bigint: true })
  const b = lstatSync(second, { bigint: true })
  if (!a.isFile() || !b.isFile() || (a.dev === b.dev && a.ino === b.ino)) {
    throw new Error("independent_files_required")
  }
}

/** ファイルの配置や行の格納順に依存せず、列の型と値、重複を含めて照合する。本文と個々のハッシュは出力しない。 */
function fingerprint(database: DatabaseSync) {
  database.exec("PRAGMA query_only = ON; BEGIN")
  if (
    database.prepare("PRAGMA integrity_check").get()?.integrity_check !== "ok" ||
    database.prepare("PRAGMA foreign_key_check").get()
  ) {
    throw new Error("database_integrity_failed")
  }
  const schema = database
    .prepare(
      "SELECT type, name, tbl_name, sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY type, name",
    )
    .all()
  const tables = schema.filter((row) => row.type === "table")
  for (const name of [
    "system_attachments",
    "system_audit_events",
    "system_accounts",
    "company_resource_revisions",
  ]) {
    if (!tables.some((row) => row.name === name)) {
      throw new Error("incomplete_schema")
    }
  }
  const digest = createHash("sha256").update(JSON.stringify(schema))
  let rows = 0
  for (const table of tables) {
    const name = z
      .string()
      .regex(/^[a-zA-Z_][a-zA-Z_0-9]*$/)
      .parse(table.name)
    const columns = database.prepare(`SELECT * FROM "${name}" LIMIT 0`).columns()
    const order = columns.map((_, index) => `${index + 1} COLLATE BINARY`).join(",")
    const read = database.prepare(`SELECT * FROM "${name}" ORDER BY ${order}`)
    read.setReadBigInts(true)
    digest.update(JSON.stringify(name) + "\n")
    for (const row of read.iterate()) {
      digest.update(
        JSON.stringify(row, (_key, value: unknown) =>
          typeof value === "bigint" ? { integer: value.toString() } : value,
        ) + "\n",
      )
      rows++
    }
  }
  return { hash: digest.digest("hex"), tables: tables.length, rows }
}

async function hashFile(path: string) {
  const hash = createHash("sha256")
  for await (const part of createReadStream(path)) {
    hash.update(part)
  }
  return hash.digest("hex")
}

type Props = Readonly<{
  expected: string
  restored: string
  ledgerPath: string
  controlPath: string
}>

/** 隔離環境で同じ時点の正本の控えと復旧結果を比較する。どちらにも書き込まない。 */
export async function verifyRestoration(props: Props) {
  const policy = controls.parse(JSON.parse(readFileSync(props.controlPath, "utf8")))
  const interruption = Date.parse(policy.interrupted_at)
  const lost = (interruption - Date.parse(policy.recovery_point)) / 1000
  const downtime = (Date.parse(policy.restored_at) - interruption) / 1000
  if (
    lost < 0 ||
    downtime < 0 ||
    lost > policy.max_data_loss_seconds ||
    downtime > policy.max_downtime_seconds
  ) {
    throw new Error("recovery_objective_missed")
  }
  if (!statSync(props.ledgerPath).isFile()) {
    throw new Error("erasure_ledger_required")
  }
  const ledger = readLedger(props.ledgerPath)
  if (ledger instanceof Error) {
    throw new Error("invalid_erasure_ledger")
  }
  const first = join(props.expected, "database.sqlite")
  const second = join(props.restored, "database.sqlite")
  independentFiles(first, second)
  const expected = new DatabaseSync(first, { readOnly: true })
  try {
    const restored = new DatabaseSync(second, { readOnly: true })
    try {
      const reference = fingerprint(expected)
      const actual = fingerprint(restored)
      if (reference.hash !== actual.hash) {
        throw new Error("snapshot_mismatch")
      }
      const keys = restored.prepare(
        "SELECT 1 FROM system_attachments WHERE id=? AND (status <> 'erased' OR wrapped_dek IS NOT NULL OR wrapped_dek_iv IS NOT NULL)",
      )
      for (const entry of ledger) {
        if (entry.attachmentIds.some((id) => keys.get(z.uuid().lowercase().parse(id)))) {
          throw new Error("erasure_not_reapplied")
        }
      }
      const active = restored.prepare(
        "SELECT 1 FROM system_accounts WHERE id=? AND status <> 'suspended' AND closed_at IS NULL",
      )
      const delegated = restored.prepare(
        "SELECT 1 FROM system_delegations WHERE id=? AND (revoked_at IS NULL OR revoked_at>?)",
      )
      const bound = restored.prepare(
        `SELECT 1 FROM system_role_bindings WHERE id=? AND (revoked_at IS NULL OR revoked_at>?)
          UNION ALL SELECT 1 FROM system_group_role_bindings WHERE id=? AND (revoked_at IS NULL OR revoked_at>?)`,
      )
      const at = Date.parse(policy.restored_at)
      if (
        policy.suspended_accounts.some((id) => active.get(id)) ||
        policy.revoked_delegations.some((id) => delegated.get(id, at)) ||
        policy.revoked_role_bindings.some((id) => bound.get(id, at, id, at))
      ) {
        throw new Error("access_restored")
      }
      let attachments = 0
      for (const row of restored
        .prepare("SELECT object_key FROM system_attachments WHERE status IN ('pending','linked')")
        .iterate()) {
        const key = z.string().regex(ATTACHMENT_OBJECT_KEY).parse(row.object_key)
        const source = join(props.expected, key)
        const copy = join(props.restored, key)
        independentFiles(source, copy)
        if (!statSync(source).size || (await hashFile(source)) !== (await hashFile(copy))) {
          throw new Error("attachment_mismatch")
        }
        attachments++
      }
      return {
        tables: actual.tables,
        rows: actual.rows,
        attachments,
        erasure_events: ledger.length,
        data_loss_seconds: lost,
        downtime_seconds: downtime,
      }
    } finally {
      restored.close()
    }
  } finally {
    expected.close()
  }
}

if (import.meta.main) {
  const [expected, restored, ledgerPath, controlPath] = process.argv.slice(2)
  if (process.argv.length !== 6 || !expected || !restored || !ledgerPath || !controlPath) {
    console.error("expected-directory restored-directory erasure-ledger controls-file")
    process.exitCode = 2
  } else {
    try {
      console.log(
        JSON.stringify(await verifyRestoration({ expected, restored, ledgerPath, controlPath })),
      )
    } catch (error) {
      const reason =
        error instanceof Error && /^[a-z_]+$/.test(error.message)
          ? error.message
          : "unreadable_input"
      console.error(reason)
      process.exitCode = 1
    }
  }
}
