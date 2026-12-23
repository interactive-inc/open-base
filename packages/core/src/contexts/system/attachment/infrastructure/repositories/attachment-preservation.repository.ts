import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"

/** 入口が確かめた権限と再認証の証明。参照と保存のたびに、同じバッチで先に検査し直す。 */
type Authorization = Readonly<{
  assertions: ReadonlyArray<D1PreparedStatement>
}>

const projection = sql`json_object('id', id, 'attachmentId', attachment_id, 'sha256', plaintext_sha256,
  'kind', kind, 'retainUntil', strftime('%Y-%m-%dT%H:%M:%fZ', retain_until / 1000.0, 'unixepoch'),
  'reason', reason, 'actorAccountId', created_by_account_id,
  'createdAt', strftime('%Y-%m-%dT%H:%M:%fZ', created_at / 1000.0, 'unixepoch'),
  'auditEventId', created_audit_event_id, 'revision', revision,
  'release', CASE WHEN released_at IS NULL THEN NULL ELSE json_object(
    'operationId', release_operation_id, 'reason', release_reason, 'actorAccountId', released_by_account_id,
    'at', strftime('%Y-%m-%dT%H:%M:%fZ', released_at / 1000.0, 'unixepoch'),
    'auditEventId', release_audit_event_id) END) AS snapshot_json`

/** 添付の保全を、現在の操作資格と監査の検査を含むtransactionへ保存する。 */
export class AttachmentPreservationRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(
    authorization: Authorization,
    id: string,
  ): Promise<AttachmentPreservationEntity | null | Error> {
    const rows = await this.read(
      authorization,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT ${projection} FROM system_attachment_preservations WHERE id = ${id}`,
      ),
    )

    return rows instanceof Error ? rows : (rows.at(0) ?? null)
  }

  async findMany(
    authorization: Authorization,
    attachmentId: string,
    afterId: string,
    limit: number,
  ): Promise<ReadonlyArray<AttachmentPreservationEntity> | Error> {
    return this.read(
      authorization,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT ${projection} FROM system_attachment_preservations
      WHERE attachment_id = ${attachmentId} AND id > ${afterId} ORDER BY id LIMIT ${limit}`,
      ),
    )
  }

  private async read(
    authorization: Authorization,
    statement: D1PreparedStatement,
  ): Promise<ReadonlyArray<AttachmentPreservationEntity> | Error> {
    try {
      const batch = await this.c.env.DB.batch<{ snapshot_json: string }>([
        ...authorization.assertions,
        statement,
      ])

      if (
        batch.length !== authorization.assertions.length + 1 ||
        batch.some((result) => !result.success)
      ) {
        return new Error("preservation read failed")
      }

      const entities: AttachmentPreservationEntity[] = []

      for (const row of batch.at(-1)?.results ?? []) {
        const entity = AttachmentPreservationEntity.create(JSON.parse(row.snapshot_json))

        if (entity instanceof Error) {
          return new Error("stored preservation is invalid", { cause: entity })
        }

        entities.push(entity)
      }

      return entities
    } catch (cause) {
      return new Error("preservation read failed", { cause })
    }
  }

  prepareWrite(
    authorization: Authorization,
    entity: Omit<AttachmentPreservationEntity, "audit" | "matchesCreation" | "lift">,
    audit: SystemAuditEventValue,
  ): ReadonlyArray<D1PreparedStatement> {
    const statement =
      entity.release === null
        ? toD1Statement(
            this.c.env.DB,
            sql`INSERT INTO system_attachment_preservations
        (id, attachment_id, plaintext_sha256, kind, retain_until, reason, created_by_account_id, created_at, created_audit_event_id, revision)
        VALUES (${entity.id}, ${entity.attachmentId}, ${entity.sha256}, ${entity.kind}, ${entity.retainUntil === null ? null : Date.parse(entity.retainUntil)}, ${entity.reason}, ${entity.actorAccountId}, ${Date.parse(entity.createdAt)}, ${entity.auditEventId}, 1)`,
          )
        : toD1Statement(
            this.c.env.DB,
            sql`UPDATE system_attachment_preservations SET revision = 2,
        release_operation_id = ${entity.release.operationId}, released_by_account_id = ${entity.release.actorAccountId}, released_at = ${Date.parse(entity.release.at)}, release_reason = ${entity.release.reason},
        release_audit_event_id = ${entity.release.auditEventId} WHERE id = ${entity.id} AND revision = 1 AND kind = 'hold'`,
          )

    return [
      ...authorization.assertions,
      ...new SystemAuditWriter(this.c).prepareAppend(audit),
      statement,
      // 同じ保全への同時の書込みに負けた時は、対象が見つからない失敗と区別して競合として扱う。
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = 0 THEN json_extract('{}', 'attachment_preservation_revision_changed') ELSE 1 END AS ok`,
      ),
    ]
  }

  async write(
    authorization: Authorization,
    entity: AttachmentPreservationEntity,
    audit: SystemAuditEventValue,
  ): Promise<"written" | Error> {
    try {
      const statements = [...this.prepareWrite(authorization, entity, audit)]
      const results = await this.c.env.DB.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? "written"
        : new Error("preservation write failed")
    } catch (cause) {
      if (
        cause instanceof Error &&
        /UNIQUE constraint failed|integer overflow|attachment_preservation_target_unavailable|attachment_preservation_revision_changed/.test(
          cause.message,
        )
      ) {
        return new ConflictError(
          "保全の内容または対象の状態が変わっています",
          "preservation_conflict",
          { cause },
        )
      }

      return new Error("preservation write failed", { cause })
    }
  }
}
