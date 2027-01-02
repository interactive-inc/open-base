import { PrepareApprovedAttachmentDestruction } from "@open-base/core/attachment/attachment/interface/operations/prepare-approved-attachment-destruction"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, eq, sql } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import {
  recruitmentApplicationRevisions as applications,
  recruitmentErasures as erasures,
} from "@open-base/core/database/schema/recruitment/recruitment"
import { ApplicationRetentionValue } from "@open-base/core/recruitment/recruitment/domain/values/application-retention.value"
import type { CandidateErasureEntity } from "@open-base/core/recruitment/recruitment/domain/entities/candidate-erasure.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

type ErasureRow = Readonly<{
  candidate_id: string
  basis: string
  erased_at: string
  approval_number?: number | null
  application_ids_json: string
}>
const targetSchema = z.strictObject({
  id: z.uuid(),
  documents: z
    .array(z.strictObject({ attachment_id: z.uuid(), sha256: z.string().regex(/^[a-f0-9]{64}$/) }))
    .optional(),
  recordedAt: z.string(),
  revision: z.number().int().positive(),
  status: z.enum([
    "screening",
    "offer_proposed",
    "offered",
    "accepted",
    "handed_over",
    "rejected",
    "declined",
    "withdrawn",
    "cancelled",
  ]),
  erase_due_on: z.iso.date().nullable(),
})
const CLOSED = sql`('rejected', 'declined', 'withdrawn', 'cancelled')`

function erasureOf(row: ErasureRow) {
  return {
    ...(row.approval_number ? { application_number: row.approval_number } : {}),
    candidate_id: row.candidate_id,
    basis: row.basis,
    erased_at: row.erased_at,
    application_ids: z.array(z.uuid()).parse(JSON.parse(row.application_ids_json)),
  }
}

/** 候補者ごとに、各応募の最新の版を読む式。`candidate` で一人に絞る。 */
function latestApplications(candidate?: string) {
  return sql`SELECT current.record_id AS id, current.revision AS revision,
      json_extract(current.snapshot_json, '$.candidate_id') AS candidate_id,
      json_extract(current.snapshot_json, '$.status') AS status,
      current.recorded_at AS recordedAt,
      json_extract(current.snapshot_json, '$.documents') AS documents_json,
      json_extract(current.snapshot_json, '$.erase_due_on') AS erase_due_on
    FROM ${applications} current
    WHERE current.revision = (
      SELECT max(${applications.revision}) FROM ${applications}
      WHERE ${applications.recordId} = current.record_id
    )${candidate === undefined ? sql`` : sql` AND json_extract(current.snapshot_json, '$.candidate_id') = ${candidate}`}`
}

/**
 * 候補者の消去の保存先。消去の記録を先に入れ、同じバッチで候補者の全ての応募の版を削除する。
 * 応募の表は消去の記録がある候補者の版だけを削除させ、消去した候補者に版を足させない。
 */
export class CandidateErasureRepository {
  constructor(private readonly c: Context) {}

  /**
   * 全ての応募が選考を終えた候補者と、消去の期限を返す。`due_by` を指定するとその日までに期限が来る
   * 候補者に絞る。氏名や連絡先は返さず、識別子と期限だけを返す。
   */
  async listDue(query: Readonly<{ due_by?: string; offset: number; limit: number }>) {
    const statement = toD1Statement(
      this.c.env.DB,
      sql`WITH latest AS (${latestApplications()})
        SELECT candidate_id,
          json_group_array(json_object('id', id, 'revision', revision)) AS applications_json,
          max(erase_due_on) AS erase_due_on
        FROM latest GROUP BY candidate_id
        HAVING sum(status NOT IN ${CLOSED}) = 0${
          query.due_by === undefined ? sql`` : sql` AND max(erase_due_on) <= ${query.due_by}`
        }
        ORDER BY erase_due_on, candidate_id LIMIT ${query.limit} OFFSET ${query.offset}`,
    )

    const result = (
      await this.c.env.DB.batch<{
        candidate_id: string
        applications_json: string
        erase_due_on: string
      }>([statement, ...this.c.var.revisions.access.guards])
    )[0]

    if (!result) {
      throw new Error("recruitment_erasure_read_unavailable")
    }

    const rows = result.results.map((row) => ({
      candidate_id: row.candidate_id,
      applications: z
        .array(z.strictObject({ id: z.uuid(), revision: z.number().int().positive() }))
        .parse(JSON.parse(row.applications_json)),
      erase_due_on: row.erase_due_on,
    }))

    await this.c.var.revisions.access.disclose(
      "recruitment_application",
      rows.flatMap((row) => row.applications),
    )

    return rows.map((row) => ({
      candidate_id: row.candidate_id,
      application_ids: row.applications.map((application) => application.id).sort(),
      erase_due_on: row.erase_due_on,
    }))
  }

  /** 同じ冪等キーの消去、候補者の消去の記録、各応募の最新の版を一度に読む。 */
  async load(candidateId: string, key: string) {
    const columns = {
      candidate_id: erasures.candidateId,
      basis: erasures.basis,
      erased_at: erasures.erasedAt,
      application_ids_json: erasures.applicationIdsJson,
      approval_number: erasures.approvalNumber,
    }

    const batch2 = await this.c.env.DB.batch([
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(erasures)
          .where(
            and(
              eq(erasures.actorAccountId, this.c.var.revisions.access.accountId),
              eq(erasures.idempotencyKey, key),
            ),
          ),
      ),
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select(columns)
          .from(erasures)
          .where(eq(erasures.candidateId, candidateId)),
      ),
      toD1Statement(this.c.env.DB, latestApplications(candidateId)),
      ...this.c.var.revisions.access.guards,
    ])

    const replay = batch2[0]
    const erased = batch2[1]
    const targets = batch2[2]
    const first = (value: typeof replay) => (value?.results[0] as ErasureRow | undefined) ?? null
    const replayed = first(replay)
    const existing = first(erased)

    return {
      replay: replayed ? erasureOf(replayed) : null,
      erased: existing ? erasureOf(existing) : null,
      targets: (targets?.results ?? []).map((row) => {
        const raw = row as Record<string, unknown>

        const target = {
          ...omitKeys(raw, ["candidate_id", "documents_json"]),
          documents:
            raw.documents_json === null
              ? undefined
              : (JSON.parse(z.string().parse(raw.documents_json)) as unknown),
        }

        return new ApplicationRetentionValue(targetSchema.parse(target))
      }),
    }
  }

  async save(
    erasure: CandidateErasureEntity,
    key: string,
    grant?: { approval: ApprovedSubmission; payload: Readonly<Record<string, string | number>> },
  ) {
    if (erasure.documents.length > 0 !== Boolean(grant)) {
      return new ConflictError("recruitment_erasure_approval_required")
    }

    const destroy = grant
      ? await new PrepareApprovedAttachmentDestruction(this.c).execute({
          documents: erasure.documents,
          approval: grant.approval,
          payload: grant.payload,
        })
      : []

    if (destroy instanceof Error) {
      return destroy
    }

    const expected = JSON.stringify(
      erasure.applications.map((target) => ({ id: target.id, revision: target.revision })),
    )

    const unchanged = batchGuard(
      this.c.env.DB,
      sql`(SELECT count(DISTINCT ${applications.recordId}) FROM ${applications}
          WHERE json_extract(${applications.snapshotJson}, '$.candidate_id') = ${erasure.version.candidate_id}
        ) = ${erasure.applications.length} AND (
          SELECT count(*) FROM json_each(${expected}) target
          WHERE (
            SELECT max(${applications.revision}) FROM ${applications}
            WHERE ${applications.recordId} = json_extract(target.value, '$.id')
              AND json_extract(${applications.snapshotJson}, '$.candidate_id') = ${erasure.version.candidate_id}
          ) = json_extract(target.value, '$.revision')
        ) = ${erasure.applications.length}`,
    )

    const ids = JSON.stringify(erasure.applicationIds)
    const erasedAt = this.c.var.revisions.access.now.toISOString()

    const insert = toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${erasures} (${sql.join(
        [
          erasures.candidateId,
          erasures.actorAccountId,
          erasures.requestId,
          erasures.idempotencyKey,
          erasures.erasedAt,
          erasures.basis,
          erasures.applicationIdsJson,
          erasures.approvalNumber,
        ].map((column) => sql.identifier(column.name)),
        sql`, `,
      )}) VALUES (${erasure.version.candidate_id}, ${this.c.var.revisions.access.accountId}, ${this.c.var.revisions.access.requestId}, ${key}, ${erasedAt}, ${erasure.version.basis}, ${ids},${grant?.approval.number ?? null})`,
    )

    const remove = toD1Statement(
      this.c.env.DB,
      sql`DELETE FROM ${applications} WHERE json_extract(${applications.snapshotJson}, '$.candidate_id') = ${erasure.version.candidate_id}`,
    )

    try {
      await this.c.env.DB.batch([
        ...this.c.var.revisions.access.guards,
        unchanged,
        insert,
        ...destroy,
        remove,
        ...this.c.var.revisions.access.audit({
          targetType: "recruitment_erasure",
          targetId: erasure.version.candidate_id,
          revision: 1,
          action: "recruitment_erasure.record.saved",
          ...(grant
            ? {
                metadata: {
                  applicationNumber: grant.approval.number,
                  documentCount: erasure.documents.length,
                },
              }
            : {}),
        }),
      ])

      return {
        ...(grant ? { application_number: grant.approval.number } : {}),
        candidate_id: erasure.version.candidate_id,
        basis: erasure.version.basis,
        erased_at: erasedAt,
        application_ids: erasure.applicationIds,
      }
    } catch (error) {
      const loaded = await this.load(erasure.version.candidate_id, key)

      if (loaded.replay) {
        return loaded.replay.candidate_id === erasure.version.candidate_id &&
          loaded.replay.application_number === grant?.approval.number &&
          loaded.replay.basis === erasure.version.basis
          ? loaded.replay
          : new ConflictError("idempotency_key_reused")
      }

      if (loaded.erased) {
        return new ConflictError("recruitment_candidate_erased")
      }

      if (error instanceof Error && /attachment_preserved/i.test(error.message)) {
        return new ConflictError("recruitment_document_preserved", undefined, { cause: error })
      }

      if (
        error instanceof Error &&
        /malformed JSON|constraint|attachment_key_destruction_incomplete/i.test(error.message)
      ) {
        return new ConflictError("recruitment_erasure_conflict")
      }

      throw error
    }
  }
}
