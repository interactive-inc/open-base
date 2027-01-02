import { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { SubmissionEvidence } from "@open-base/core/approval/workflow/domain/values/submission-evidence.value"
import { PrepareApprovedAttachmentDestruction } from "@open-base/core/attachment/attachment/interface/operations/prepare-approved-attachment-destruction"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { HealthRecordRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-record.repository"
import { ApplicationError, UnavailableError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import {
  healthErasures as erasures,
  healthRecordRevisions as records,
} from "@open-base/core/database/schema/safety/health"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 消去の候補。従業員の記録ごとの最新の版、種類、最後の版を記録した日。 */
type HealthErasureCandidate = Readonly<{
  id: string
  type: "checkup" | "interview" | "stress_check_round" | "stress_check_result"
  revision: number
  lastRecordedOn: string
}>

/** 消す記録。保存の最後の日はドメインが規則の版で求める。 */
type HealthErasureTarget = HealthErasureCandidate & Readonly<{ retainUntil: string }>

/**
 * 保存の期間を過ぎた健康の記録の消去。消去の行を足し、同じバッチで記録のすべての版を消す。消去の行が無い記録の削除と、
 * 保存の最後の日を過ぎていない記録の消去の行はtriggerが拒否する。消したことは閲覧の記録に識別子と版だけで残す。
 */
export class HealthErasureRepository {
  constructor(private readonly c: Context) {}

  /** 従業員の健康の記録を、記録ごとの最新の版と最後の版を記録した日で返す。中身は返さない。 */
  async readCandidates(employeeId: string): Promise<HealthErasureCandidate[]> {
    const result = (
      await this.c.env.DB.batch<{
        id: string
        type: HealthErasureCandidate["type"]
        revision: number
        last_recorded_on: string
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.record_id AS id, json_extract(current.snapshot_json, '$.type') AS type,
            current.revision AS revision,
            (SELECT max(json_extract(every.snapshot_json, '$.recorded_on')) FROM ${records} every
              WHERE every.record_id = current.record_id) AS last_recorded_on
          FROM ${records} current
          WHERE json_extract(current.snapshot_json, '$.employee_id') = ${employeeId}
            AND current.revision = (SELECT max(latest.revision) FROM ${records} latest
              WHERE latest.record_id = current.record_id)
          ORDER BY current.record_id`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("health_erasure_unavailable")
    }

    return result.results.map((row) => ({
      id: row.id,
      type: row.type,
      revision: row.revision,
      lastRecordedOn: row.last_recorded_on,
    }))
  }

  /**
   * 消去の行を足して記録の版を消す。読んだ版が保存の時にも最新であることを同じバッチで確かめ、間に版が足されていれば
   * すべてを取り消して競合を返す。
   */
  private prepare(
    targets: ReadonlyArray<HealthErasureTarget>,
    input: Readonly<{ employeeId: string; privacyActionId: string; today: string }>,
  ) {
    const access = this.c.var.revisions.access

    const statements = targets.flatMap((target) => [
      batchGuard(
        this.c.env.DB,
        sql`(SELECT max(${records.revision}) FROM ${records}
          WHERE ${records.recordId} = ${target.id}) = ${target.revision}`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`INSERT INTO ${erasures} (record_id, record_type, employee_id, privacy_action_id, retain_until,
          erased_on, actor_account_id, request_id, erased_at)
          VALUES (${target.id}, ${target.type}, ${input.employeeId}, ${input.privacyActionId},
          ${target.retainUntil}, ${input.today}, ${access.accountId}, ${access.requestId},
          ${access.now.toISOString()})`,
      ),
      toD1Statement(this.c.env.DB, sql`DELETE FROM ${records} WHERE record_id = ${target.id}`),
    ])

    const event = new HealthAccessEventRepository(this.c).prepareAccess({
      action: "erased",
      scope: null,
      subjectEmployeeId: input.employeeId,
      records: targets.map((target) => ({
        type: target.type,
        id: target.id,
        revision: target.revision,
      })),
    })

    return [...access.guards, ...statements, event]
  }

  async prepareForRequest(
    targets: ReadonlyArray<HealthErasureTarget>,
    candidates: ReadonlyArray<HealthErasureCandidate>,
    input: Readonly<{
      employeeId: string
      privacyActionId: string
      today: string
      requestId: string
      preservationReference: string
      contents: JsonSealer
      procedure: string | undefined
      submission: SubmissionEvidence | ApplicationError | null
      applicationNumber: number | null
      preview: boolean
    }>,
  ) {
    const proof = batchGuard(
      this.c.env.DB,
      sql`(SELECT json_group_array(json_array(record_id,revision)) FROM (
      SELECT record_id,max(revision) AS revision FROM ${records} WHERE json_extract(snapshot_json,'$.employee_id')=${input.employeeId}
      GROUP BY record_id ORDER BY record_id))=${JSON.stringify(candidates.map((item) => [item.id, item.revision]))}`,
    )

    if (!targets.length) {
      if (input.applicationNumber !== null) {
        return new ConflictError("health_erasure_approval_not_applicable")
      }

      return { statements: [proof] }
    }

    const linked = await new HealthRecordRepository(this.c).documentsForErasure(
      targets.map((t) => t.id),
      input.contents,
    )

    if (linked instanceof ApplicationError) {
      return linked
    }

    if (!linked.submittedAt || !linked.documents.length) {
      return new ConflictError("health_erasure_records_changed")
    }

    if (!input.procedure) {
      return new UnavailableError("health_erasure_approval_unavailable")
    }

    const payload = {
      action_id: input.privacyActionId,
      records_hash: await toSha256Hex(
        JSON.stringify([input.requestId, input.preservationReference, targets]),
      ),
      documents_hash: await toSha256Hex(JSON.stringify(linked.documents)),
    }

    if (input.preview) {
      return {
        procedure: input.procedure,
        approval_payload: payload,
        document_count: linked.documents.length,
      }
    }

    if (!input.applicationNumber) {
      return new ConflictError("health_erasure_approval_required")
    }

    const approval = ApprovedSubmission.verify({
      submission: input.submission,
      procedure: input.procedure,
      author: this.c.var.revisions.access.accountId,
      submittedAt: linked.submittedAt,
    })

    if (approval instanceof ApplicationError) {
      return approval
    }

    if (!approval.matches(input.applicationNumber, payload)) {
      return new ConflictError("health_erasure_approval_invalid")
    }

    const destruction = await new PrepareApprovedAttachmentDestruction(this.c).execute({
      documents: linked.documents,
      approval,
      payload,
    })

    if (destruction instanceof ApplicationError) {
      return destruction
    }

    return { statements: [proof, ...destruction, ...this.prepare(targets, input)] }
  }

  async erase(
    targets: ReadonlyArray<HealthErasureTarget>,
    input: Readonly<{ employeeId: string; privacyActionId: string; today: string }>,
  ) {
    try {
      await this.c.env.DB.batch(this.prepare(targets, input))

      return { erased: targets.length }
    } catch (error) {
      if (
        error instanceof Error &&
        /malformed JSON|catalog_revision_conflict/i.test(error.message)
      ) {
        return new ConflictError("catalog_write_conflict", undefined, { cause: error })
      }

      throw error
    }
  }
}
