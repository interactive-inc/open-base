import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import type { SystemAttachmentRow } from "@open-base/core/database/schema/system/attachment/system-attachment"

type Context = SystemD1Context

/**
 * 閲覧監査と同じtransactionで、認証状態と復号した添付の版、内容の検査の状態を照合する。
 * Sessionのfamilyは時刻でなく未失効そのものを照合し、取得中に完了したログアウトも開示前に検出する。
 */
export class PrepareAttachmentReadGuardAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(
    input: Readonly<{
      attachment: SystemAttachmentRow
      authentication: SystemReadAuthentication
      at: Date
    }>,
  ): ReadonlyArray<D1PreparedStatement> {
    const row = input.attachment
    const authentication = input.authentication

    return [
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
        WITH evaluation AS (SELECT max(${input.at.getTime()}, CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at)
        SELECT 1 FROM system_accounts account
        LEFT JOIN system_principals principal ON principal.account_id = account.id
        LEFT JOIN system_machine_credentials credential
          ON credential.principal_id = principal.id AND credential.id = ${authentication.machineCredentialId ?? null}
        LEFT JOIN system_identity_bindings identity ON identity.account_id=account.id AND identity.id=${authentication.identityBindingId}
        LEFT JOIN system_connectors connector ON connector.id = principal.connector_id
        WHERE account.id = ${authentication.accountId} AND account.status = 'active' AND account.closed_at IS NULL
          AND account.token_version = ${authentication.tokenVersion} AND account.created_at <= ${input.at.getTime()}
          AND ${authentication.issuedAtMs} <= (SELECT at FROM evaluation) AND (SELECT at FROM evaluation) < ${authentication.expiresAtMs}
          AND (${authentication.sessionFamilyId} IS NULL OR EXISTS (SELECT 1 FROM system_sessions session
            WHERE session.family_id = ${authentication.sessionFamilyId} AND session.account_id = account.id AND session.revoked_at IS NULL))
          AND (${authentication.identityBindingId} IS NULL OR (identity.id IS NOT NULL AND identity.revoked_at IS NULL
            AND identity.created_at <= (SELECT at FROM evaluation) AND identity.activated_at IS NOT NULL
            AND identity.activated_at <= (SELECT at FROM evaluation)))
          AND ((${authentication.machineCredentialId ?? null} IS NULL AND (principal.id IS NULL OR principal.kind = 'human'))
            OR (${authentication.machineCredentialId ?? null} IS NOT NULL AND principal.kind IN ('agent', 'service', 'connector')
              AND credential.status = 'active' AND credential.revoked_at IS NULL
              AND credential.created_at <= ${authentication.issuedAtMs} AND credential.created_at <= ${input.at.getTime()}
              AND credential.last_used_at >= ${authentication.issuedAtMs}
              AND (credential.expires_at IS NULL OR (credential.expires_at > ${authentication.issuedAtMs} AND credential.expires_at > (SELECT at FROM evaluation)))
              AND (principal.kind <> 'connector' OR connector.status = 'active')))
        ) THEN 1 ELSE json_extract('{}', 'attachment_read_actor_changed') END`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
        SELECT 1 FROM system_attachments WHERE id = ${row.id} AND owner_account_id = ${authentication.accountId}
          AND status = ${row.status} AND status IN ('uploading', 'pending')
          AND plaintext_sha256 = ${row.plaintextSha256} AND file_name = ${row.fileName} AND content_type = ${row.contentType} AND byte_size = ${row.byteSize}
          AND object_key = ${row.objectKey} AND wrapped_dek = ${row.wrappedDek} AND wrapped_dek_iv = ${row.wrappedDekIv} AND content_iv = ${row.contentIv}
          AND kek_version = ${row.kekVersion} AND created_at = ${row.createdAt.getTime()} AND created_at <= ${input.at.getTime()}
          AND linked_at IS NULL AND erased_at IS NULL
        ) THEN 1 ELSE json_extract('{}', 'attachment_read_target_changed') END`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
        SELECT 1 FROM system_attachment_scans WHERE attachment_id = ${row.id} AND state IN ('clean', 'unscanned')
        ) THEN 1 ELSE json_extract('{}', 'attachment_read_scan_unaccepted') END`,
      ),
    ]
  }

  /** 内容の検査が clean か unscanned でなければ "scan" を返す。 */
  static rejection(cause: unknown): "actor" | "target" | "scan" | null {
    const visited = new Set<Error>()

    for (let error = cause; error instanceof Error && !visited.has(error); error = error.cause) {
      if (
        /(?:bad JSON path:|JSON path error near)\s*['"]attachment_read_actor_changed['"]/i.test(
          error.message,
        )
      )
        return "actor"
      if (
        /(?:bad JSON path:|JSON path error near)\s*['"]attachment_read_target_changed['"]/i.test(
          error.message,
        )
      )
        return "target"
      if (
        /(?:bad JSON path:|JSON path error near)\s*['"]attachment_read_scan_unaccepted['"]/i.test(
          error.message,
        )
      )
        return "scan"
      visited.add(error)
    }

    return null
  }
}
