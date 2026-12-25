import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ForbiddenError } from "@open-base/core/lib/errors"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import type { PasskeyEnrollmentEntity } from "@open-base/core/system/identity/domain/entities/passkey-enrollment.entity"
import { AuthorizeCredentialIssuance } from "@open-base/core/system/identity/interface/queries/authorize-credential-issuance"

type SystemPasskeyEnrollmentTarget = Readonly<{
  accountId: AccountIdValue["value"]
  identityId: IdentityIdValue["value"]
  email: string
}>

type TargetRow = Readonly<{ account_id: string; identity_id: string; email: string | null }>

const ABORT_UNLESS_ONE_CHANGED = sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`

/**
 * パスキー招待をtokenのhashだけで保存する。
 * 1つのAccountで使える招待は常に1件で、発行すると未使用の招待を失効させる。
 * 使うときは招待の消費とIdentityの有効化を同じbatchで行い、どちらかが失敗すれば両方戻す。
 */
export class SystemPasskeyEnrollmentAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 前の招待の失効、発行、監査の文。AccountやIdentityの作成と同じbatchへ載せられる。 */
  prepareIssue(
    enrollment: PasskeyEnrollmentEntity,
    audit: SystemAuditEventValue,
  ): ReadonlyArray<D1PreparedStatement> {
    const database = this.c.env.DB
    const createdAt = enrollment.createdAt.getTime()

    return [
      toD1Statement(
        database,
        sql`UPDATE system_passkey_enrollments
           SET revoked_at = ${createdAt}
           WHERE account_id = ${enrollment.accountId} AND consumed_at IS NULL AND revoked_at IS NULL
             AND created_at <= ${createdAt}`,
      ),
      toD1Statement(
        database,
        sql`INSERT INTO system_passkey_enrollments
             (id, account_id, identity_id, token_hash, reason, issued_by_account_id,
              created_at, expires_at, consumed_at, revoked_at)
           VALUES (${enrollment.id}, ${enrollment.accountId}, ${enrollment.identityId}, ${enrollment.tokenHash}, ${enrollment.reason}, ${enrollment.issuedByAccountId}, ${createdAt}, ${enrollment.expiresAt.getTime()}, NULL, NULL)`,
      ),
      ...new SystemAuditWriter(this.c).prepareAppend(audit),
    ]
  }

  /**
   * 既存のAccountへ招待だけを発行する。前の招待の失効と監査も同じbatchで行う。
   * 招待を使えば対象のAccountでサインインできるので、発行する人が対象の権限を全て持つことも、同じbatchで確かめる。
   */
  async issue(
    enrollment: PasskeyEnrollmentEntity,
    audit: SystemAuditEventValue,
  ): Promise<"issued" | Error> {
    try {
      const results = await this.c.env.DB.batch([
        ...this.prepareIssuerGuard(enrollment),
        ...this.prepareIssue(enrollment, audit),
      ])

      return results.some((result) => !result.success)
        ? new Error("passkey enrollment issuance did not succeed")
        : "issued"
    } catch (caught) {
      if (caught instanceof Error && caught.message.includes("integer overflow")) {
        return new ForbiddenError("forbidden", "forbidden", { cause: caught })
      }

      return caught instanceof Error ? caught : new Error("failed to issue passkey enrollment")
    }
  }

  /** 招待の対象にできる、有効なAccountのパスキーIdentityを返す。 */
  async findTarget(
    accountId: AccountIdValue["value"],
  ): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT identity.account_id, identity.id AS identity_id, profile.email
         FROM system_identity_bindings identity
         INNER JOIN system_accounts account
           ON account.id = identity.account_id
          AND account.status = 'active' AND account.closed_at IS NULL
         INNER JOIN system_identity_profiles profile ON profile.identity_id = identity.id
         WHERE identity.account_id = ${accountId} AND identity.provider = 'passkey'
           AND identity.revoked_at IS NULL
         LIMIT 1`,
      ).first<TargetRow>()

      return row === null ? null : this.toTarget(row)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to read passkey enrollment target")
    }
  }

  /** 使える招待の対象を返す。期限切れ、使用済み、失効済み、Accountが無効なら null。 */
  async findUsable(
    tokenHash: string,
    now: Date,
  ): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
    const at = now.getTime()

    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT enrollment.account_id, enrollment.identity_id, profile.email
         FROM system_passkey_enrollments enrollment
         INNER JOIN system_accounts account
           ON account.id = enrollment.account_id
          AND account.status = 'active' AND account.closed_at IS NULL
         INNER JOIN system_identity_bindings identity
           ON identity.id = enrollment.identity_id
          AND identity.account_id = enrollment.account_id
          AND identity.provider = 'passkey' AND identity.revoked_at IS NULL
         INNER JOIN system_identity_profiles profile ON profile.identity_id = identity.id
         WHERE enrollment.token_hash = ${tokenHash}
           AND enrollment.consumed_at IS NULL AND enrollment.revoked_at IS NULL
           AND enrollment.created_at <= ${at} AND enrollment.expires_at > ${at}
         LIMIT 1`,
      ).first<TargetRow>()

      return row === null ? null : this.toTarget(row)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to read passkey enrollment")
    }
  }

  /**
   * 招待を一度だけ消費し、まだ有効化していないIdentityを有効化する。
   * 同時に使われた招待は片方だけが成功し、もう片方は null を返す。
   */
  async consume(
    tokenHash: string,
    now: Date,
    audit: SystemAuditEventValue,
  ): Promise<"consumed" | null | Error> {
    const database = this.c.env.DB
    const consumedAt = now.getTime()

    const statements = [
      toD1Statement(
        database,
        sql`UPDATE system_passkey_enrollments
           SET consumed_at = ${consumedAt}
           WHERE token_hash = ${tokenHash}
             AND consumed_at IS NULL AND revoked_at IS NULL
             AND created_at <= ${consumedAt} AND expires_at > ${consumedAt}
             AND EXISTS (
               SELECT 1 FROM system_accounts account
               JOIN system_identity_bindings identity ON identity.account_id = account.id
               WHERE account.id = system_passkey_enrollments.account_id
                 AND identity.id = system_passkey_enrollments.identity_id
                 AND account.status = 'active' AND account.closed_at IS NULL
                 AND identity.provider = 'passkey' AND identity.revoked_at IS NULL
             )`,
      ),
      toD1Statement(database, ABORT_UNLESS_ONE_CHANGED),
      toD1Statement(
        database,
        sql`UPDATE system_identity_bindings
           SET activated_at = ${consumedAt}
           WHERE id = (SELECT identity_id FROM system_passkey_enrollments WHERE token_hash = ${tokenHash})
             AND activated_at IS NULL AND revoked_at IS NULL`,
      ),
      toD1Statement(
        database,
        sql`UPDATE system_accounts SET token_version = token_version + 1, updated_at = ${consumedAt}
         WHERE id = (SELECT account_id FROM system_passkey_enrollments WHERE token_hash = ${tokenHash})`,
      ),
      ...new SystemAuditWriter(this.c).prepareAppend(audit),
    ]

    try {
      const results = await database.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("passkey enrollment batch did not succeed")
      }

      return "consumed"
    } catch (caught) {
      const stillUsable = await this.findUsable(tokenHash, now)

      if (stillUsable === null) {
        return null
      }

      return caught instanceof Error ? caught : new Error("failed to consume passkey enrollment")
    }
  }

  /** 発行する人がいないのは、運用者がbootstrap secretで行う復旧だけ。比べる権限が無いので、文を足さない。 */
  private prepareIssuerGuard(
    enrollment: PasskeyEnrollmentEntity,
  ): ReadonlyArray<D1PreparedStatement> {
    if (enrollment.issuedByAccountId === null) {
      return []
    }

    return [
      toD1Statement(
        this.c.env.DB,
        new AuthorizeCredentialIssuance(this.c).prepare({
          actorAccountId: enrollment.issuedByAccountId,
          accountId: enrollment.accountId,
          now: enrollment.createdAt,
          allowSelf: true,
        }),
      ),
    ]
  }

  private toTarget(row: TargetRow): SystemPasskeyEnrollmentTarget | Error {
    if (
      !AccountIdValue.isValid(row.account_id) ||
      !IdentityIdValue.isValid(row.identity_id) ||
      row.email === null
    ) {
      return new Error("passkey enrollment row is invalid")
    }

    return Object.freeze({
      accountId: row.account_id,
      identityId: row.identity_id,
      email: row.email,
    })
  }
}
