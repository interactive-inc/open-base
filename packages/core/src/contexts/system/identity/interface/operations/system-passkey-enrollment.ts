import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  type IdentityId,
  zIdentityId,
} from "@open-base/core/system/identity/lib/authentication/identity-id"

export type SystemPasskeyEnrollmentReason = "bootstrap" | "provisioning" | "reissue" | "recovery"

export type SystemPasskeyEnrollmentTarget = Readonly<{
  accountId: AccountId
  identityId: IdentityId
  email: string
}>

type SystemPasskeyEnrollmentIssue = Readonly<{
  id: string
  accountId: AccountId
  identityId: IdentityId
  tokenHash: string
  reason: SystemPasskeyEnrollmentReason
  issuedByAccountId: AccountId | null
  createdAt: Date
  expiresAt: Date
}>

type TargetRow = Readonly<{ account_id: string; identity_id: string; email: string | null }>

type PreparedSystemPasskeyEnrollment = Readonly<{
  token: string
  expiresAt: Date
  statements: ReadonlyArray<D1PreparedStatement>
}>

const ABORT_UNLESS_ONE_CHANGED = sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`

/**
 * パスキー招待をtokenのhashだけで保存する。
 * 1つのAccountで使える招待は常に1件で、発行すると未使用の招待を失効させる。
 * 使うときは招待の消費とIdentityの有効化を同じbatchで行い、どちらかが失敗すれば両方戻す。
 */
export class SystemPasskeyEnrollment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 招待と監査を、Accountの作成と同じ保存単位へ載せるために準備する。 */
  async prepare(
    input: Readonly<{
      accountId: AccountId
      identityId: IdentityId
      reason: SystemPasskeyEnrollmentReason
      issuedByAccountId: AccountId | null
      now: Date
      lifetimeMilliseconds?: number
    }>,
  ): Promise<PreparedSystemPasskeyEnrollment | Error> {
    const lifetime = input.lifetimeMilliseconds ?? 72 * 60 * 60 * 1_000

    if (
      !Number.isSafeInteger(input.now.getTime()) ||
      !Number.isSafeInteger(lifetime) ||
      lifetime <= 0
    ) {
      return new Error("passkey enrollment time is invalid")
    }

    const secrets = new SystemPrincipalSecretService()
    const token = secrets.generateRawSecret()

    if (token instanceof Error) {
      return token
    }

    const tokenHash = await secrets.hashRawSecret(token)

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    const expiresAt = new Date(input.now.getTime() + lifetime)

    const metadata = StableSystemAuditJsonValue.create({
      reason: input.reason,
      expires_at: expiresAt.toISOString(),
    })

    if (metadata === null || metadata instanceof Error) {
      return metadata ?? new Error("passkey enrollment audit is empty")
    }

    const event = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: input.issuedByAccountId,
      action: SYSTEM_AUDIT_ACTIONS.authPasskeyEnrollmentIssued,
      targetType: "system:account",
      targetId: input.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: metadata.toString(),
      occurredAt: input.now,
    })

    if (event instanceof Error) {
      return event
    }

    const statements = [
      ...this.prepareIssue({
        id: this.c.var.uuid(),
        accountId: input.accountId,
        identityId: input.identityId,
        tokenHash,
        reason: input.reason,
        issuedByAccountId: input.issuedByAccountId,
        createdAt: input.now,
        expiresAt,
      }),
      ...new SystemAuditWriter(this.c).prepareAppend(event),
    ]

    return Object.freeze({ token, expiresAt, statements })
  }

  /** 発行用の文。呼び出し側がAccountやIdentityの作成と同じbatchへ載せる。 */
  prepareIssue(issue: SystemPasskeyEnrollmentIssue): ReadonlyArray<D1PreparedStatement> {
    const database = this.c.env.DB
    const createdAt = issue.createdAt.getTime()

    return [
      toD1Statement(
        database,
        sql`UPDATE system_passkey_enrollments
           SET revoked_at = ${createdAt}
           WHERE account_id = ${issue.accountId} AND consumed_at IS NULL AND revoked_at IS NULL
             AND created_at <= ${createdAt}`,
      ),
      toD1Statement(
        database,
        sql`INSERT INTO system_passkey_enrollments
             (id, account_id, identity_id, token_hash, reason, issued_by_account_id,
              created_at, expires_at, consumed_at, revoked_at)
           VALUES (${issue.id}, ${issue.accountId}, ${issue.identityId}, ${issue.tokenHash}, ${issue.reason}, ${issue.issuedByAccountId}, ${createdAt}, ${issue.expiresAt.getTime()}, NULL, NULL)`,
      ),
    ]
  }

  /** 招待の対象にできる、有効なAccountのパスキーIdentityを返す。 */
  async findTarget(accountId: AccountId): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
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
    auditStatements: ReadonlyArray<D1PreparedStatement>,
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
      ...auditStatements,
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

  private toTarget(row: TargetRow): SystemPasskeyEnrollmentTarget | Error {
    const accountId = zAccountId.safeParse(row.account_id)
    const identityId = zIdentityId.safeParse(row.identity_id)

    if (!accountId.success || !identityId.success || row.email === null) {
      return new Error("passkey enrollment row is invalid")
    }

    return Object.freeze({
      accountId: accountId.data,
      identityId: identityId.data,
      email: row.email,
    })
  }
}
