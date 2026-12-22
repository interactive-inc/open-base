import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemTotpCredentialEntity } from "@open-base/core/system/identity/domain/entities/system-totp-credential.entity"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

type CredentialRow = Readonly<{
  account_id: string
  secret_ciphertext: string
  status: string
  last_used_step: number | null
  recovery_code_hashes: string
  created_at: number
  updated_at: number
  enabled_at: number | null
}>

/**
 * 書き込みの種類。`update` は読んだ時点の `updatedAt` と状態のままの行だけを書き換え、
 * 並行するrequestが先に同じコードや復旧コードを使っていれば batch ごと取り消す。
 */
type SystemTotpCredentialWrite =
  | Readonly<{ kind: "begin"; credential: SystemTotpCredentialEntity }>
  | Readonly<{
      kind: "update"
      previous: SystemTotpCredentialEntity
      credential: SystemTotpCredentialEntity
    }>
  | Readonly<{ kind: "delete"; previous: SystemTotpCredentialEntity }>

const COLUMNS = sql`account_id, secret_ciphertext, status, last_used_step, recovery_code_hashes,
  created_at, updated_at, enabled_at`

const ABORT_WHEN_NO_ROWS_CHANGED = sql`SELECT CASE WHEN changes() = 0 THEN json_extract('', '$') ELSE 1 END`

/** 認証アプリの登録を読み書きする。書き込みは監査文と同じbatchで確定させる。 */
export class SystemTotpCredentialRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(accountId: AccountId): Promise<SystemTotpCredentialEntity | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT ${COLUMNS} FROM system_totp_credentials WHERE account_id = ${accountId}`,
      ).first<CredentialRow>()

      return row === null ? null : toEntity(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read TOTP credential")
    }
  }

  /**
   * 登録を書き込む。条件に合う行が無ければ（有効な登録の上書き、並行する更新）`conflict` の ConflictError を返す。
   * `extraStatements` はログインの challenge の消費のように、同じbatchで確定させたい文である。
   */
  async write(
    write: SystemTotpCredentialWrite,
    extraStatements: ReadonlyArray<D1PreparedStatement>,
  ): Promise<"written" | Error> {
    try {
      const statements = [...this.prepare(write), ...extraStatements]
      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("TOTP credential write batch did not succeed")
      }

      return "written"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("malformed JSON")) {
        return new ConflictError("conflict", undefined, { cause: caught })
      }

      return caught instanceof Error ? caught : new Error("failed to write TOTP credential")
    }
  }

  private prepare(write: SystemTotpCredentialWrite): ReadonlyArray<D1PreparedStatement> {
    const database = this.c.env.DB
    const guard = toD1Statement(database, ABORT_WHEN_NO_ROWS_CHANGED)

    if (write.kind === "begin") {
      const credential = write.credential
      const createdAt = credential.createdAt.getTime()

      // 有効な登録は上書きしない。作りかけ（pending）の登録だけを新しい秘密鍵で作り直す。
      return [
        toD1Statement(
          database,
          sql`INSERT INTO system_totp_credentials (${COLUMNS})
             SELECT ${credential.accountId}, ${credential.secretCiphertext}, 'pending', NULL, '[]', ${createdAt}, ${createdAt}, NULL
             WHERE EXISTS (
               SELECT 1 FROM system_accounts account
               WHERE account.id = ${credential.accountId} AND account.status = 'active' AND account.closed_at IS NULL
             )
             ON CONFLICT (account_id) DO UPDATE SET
               secret_ciphertext = excluded.secret_ciphertext,
               last_used_step = NULL,
               recovery_code_hashes = '[]',
               created_at = excluded.created_at,
               updated_at = excluded.updated_at
             WHERE system_totp_credentials.status = 'pending'`,
        ),
        guard,
      ]
    }

    if (write.kind === "update") {
      const credential = write.credential

      return [
        toD1Statement(
          database,
          sql`UPDATE system_totp_credentials
             SET status = ${credential.status}, last_used_step = ${credential.lastUsedStep}, recovery_code_hashes = ${JSON.stringify(credential.recoveryCodeHashes)},
                 updated_at = ${credential.updatedAt.getTime()}, enabled_at = ${credential.enabledAt?.getTime() ?? null}
             WHERE account_id = ${credential.accountId} AND updated_at = ${write.previous.updatedAt.getTime()} AND status = ${write.previous.status}`,
        ),
        guard,
      ]
    }

    return [
      toD1Statement(
        database,
        sql`DELETE FROM system_totp_credentials
           WHERE account_id = ${write.previous.accountId} AND updated_at = ${write.previous.updatedAt.getTime()} AND status = ${write.previous.status}`,
      ),
      guard,
      toD1Statement(
        database,
        sql`DELETE FROM system_totp_login_challenges WHERE account_id = ${write.previous.accountId}`,
      ),
    ]
  }
}

function toEntity(row: CredentialRow): SystemTotpCredentialEntity | Error {
  return SystemTotpCredentialEntity.create({
    accountId: row.account_id,
    secretCiphertext: row.secret_ciphertext,
    status: row.status,
    lastUsedStep: row.last_used_step,
    recoveryCodeHashes: parseHashes(row.recovery_code_hashes),
    createdAt: new Date(row.created_at),
    updatedAt: new Date(row.updated_at),
    enabledAt: row.enabled_at === null ? null : new Date(row.enabled_at),
  })
}

function parseHashes(value: string): unknown {
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
