import { ConflictError } from "@open-base/core/lib/errors"
import { sourceFreezeFields } from "@open-base/core/system/record/lib/preservation/record-source-freeze-fields"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { OpenAuditWriter } from "@open-base/core/system/audit/interface/operations/open-audit-writer"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { RecordSourceFreezeEntity } from "@open-base/core/system/record/domain/entities/record-source-freeze.entity"

type OperationOptions = Readonly<{
  assertions: ReadonlyArray<D1PreparedStatement>
  approvalTask?: SystemTaskApprovalTarget
}>

/** 停止の世代・監査を同じtransactionへ保存し、解除は読取時の全状態と照合する。 */
export class RecordSourceFreezeRepository {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  withAuthorization(options: OperationOptions) {
    return Object.freeze({
      find: this.find.bind(this, options),
      prepareActiveGeneration: this.prepareActiveGeneration.bind(this, options),
      write: this.write.bind(this, options),
    })
  }

  async find(
    options: OperationOptions,
    id: string,
  ): Promise<RecordSourceFreezeEntity | null | Error> {
    try {
      const statements = [
        ...options.assertions,
        toD1Statement(
          this.c.env.DB,
          sql`SELECT snapshot_json FROM system_record_source_freezes WHERE id=${id}`,
        ),
        ...options.assertions,
      ]

      const results = await this.c.env.DB.batch<{ snapshot_json: string }>(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("record source freeze lookup failed")
      }

      const row = results[options.assertions.length]?.results[0]

      if (row === undefined) {
        return null
      }

      const freeze = RecordSourceFreezeEntity.create(JSON.parse(row.snapshot_json))

      if (
        freeze instanceof Error ||
        JSON.stringify(sourceFreezeFields(freeze)) !== row.snapshot_json
      ) {
        return new Error("stored record source freeze is invalid")
      }

      return freeze
    } catch (cause) {
      return new Error("record source freeze lookup failed", { cause })
    }
  }

  /** 読取と後続の確定を同じ未解除の停止世代へ束縛する。 */
  async prepareActiveGeneration(
    options: OperationOptions,
    input: Readonly<{ id: string; sourceNamespace: string; ownerContext: string }>,
  ) {
    const freeze = await this.find(options, input.id)

    if (freeze instanceof Error) {
      return freeze
    }

    if (freeze === null || !freeze.matchesActiveGeneration(input)) {
      return new Error("active source freeze generation required")
    }

    return Object.freeze({
      freeze,
      assertions: Object.freeze([
        ...options.assertions,
        new OpenTaskApprovalGuard(this.c).withAuthorization(options).prepare(
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM system_record_source_freezes WHERE id=${input.id} AND snapshot_json IS ${JSON.stringify(sourceFreezeFields(freeze))} AND revision=1
        ) THEN 1 ELSE json_extract('{}','record_source_freeze_generation_changed') END`,
        ),
      ]),
    })
  }

  async write(
    options: OperationOptions,
    freeze: RecordSourceFreezeEntity,
    audit: SystemAuditEventProps,
    previous: RecordSourceFreezeEntity | null = null,
  ): Promise<"written" | Error> {
    const value = sourceFreezeFields(freeze)
    const db = this.c.env.DB

    const mutation =
      previous === null
        ? toD1Statement(
            db,
            sql`INSERT INTO system_record_source_freezes
          (id,source_namespace,owner_context,revision,created_audit_event_id,release_audit_event_id,snapshot_json)
          VALUES (${value.id},${value.sourceNamespace},${value.ownerContext},${value.revision},${value.auditEventId},${value.release?.auditEventId ?? null},${JSON.stringify(value)})`,
          )
        : toD1Statement(
            db,
            sql`UPDATE system_record_source_freezes SET revision=${value.revision},release_audit_event_id=${value.release?.auditEventId ?? null},snapshot_json=${JSON.stringify(value)}
          WHERE id=${value.id} AND snapshot_json IS ${JSON.stringify(sourceFreezeFields(previous))}`,
          )

    try {
      const statements = [
        ...options.assertions,
        ...new OpenAuditWriter(this.c).prepareAppend(audit),
        mutation,
        toD1Statement(
          db,
          sql`SELECT CASE WHEN changes()=1 THEN 1 ELSE json_extract('{}','record_source_freeze_conflict') END`,
        ),
        ...options.assertions,
      ]

      const results = await db.batch(statements)

      return results.length === statements.length && results.every((result) => result.success)
        ? "written"
        : new Error("record source freeze write failed")
    } catch (cause) {
      if (
        cause instanceof Error &&
        /record_source_freeze_(creation_invalid|immutable|conflict)|record_source_already_retired/.test(
          cause.message,
        )
      ) {
        return new ConflictError("conflict", undefined, { cause })
      }

      return new Error("record source freeze write failed", { cause })
    }
  }
}
