import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import {
  recruitmentApplicationRevisions as applications,
  recruitmentPostingRevisions as postings,
} from "@open-base/core/database/schema/talent/recruitment/recruitments"
import {
  applicationSnapshotSchema,
  ApplicationEntity,
  type ApplicationSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: applications, target: "recruitment_application" }
const parse = (row: { snapshot_json: string }) =>
  applicationSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/** 求人の最新の版で、その人が選考に関わるか。 */
const selects = (postingId: SQL, employeeId: string) => sql`EXISTS (
  SELECT 1 FROM ${postings} posting, json_each(posting.snapshot_json, '$.selectors') selector
  WHERE posting.record_id = ${postingId}
    AND posting.revision = (
      SELECT max(${postings.revision}) FROM ${postings} WHERE ${postings.recordId} = posting.record_id
    )
    AND selector.value = ${employeeId}
)`

/**
 * 候補者と応募の版の保存先。一覧は、応募が属する求人の最新の版で選考に関わる人にだけ返し、
 * 返す識別子と版を開示の前に監査へ記録する。
 */
export class ApplicationRepository {
  constructor(private readonly c: Context) {}

  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<ApplicationSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.candidate_id')=${search} OR json_extract(current.snapshot_json,'$.posting_id')=${search} OR json_extract(current.snapshot_json,'$.status')=${search} OR instr(lower(json_extract(current.snapshot_json,'$.candidate.name')),lower(${search}))>0`,
        scope: selects(
          sql`json_extract(current.snapshot_json, '$.posting_id')`,
          this.c.var.revisions.employeeId,
        ),
      },
      query,
    )

    return rows.map((row) => {
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const parsed = applicationSnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      return { ...row, approval_payload: ApplicationEntity.approvalPayload(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(applications, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  /** 版を足す。候補者の情報を書ける人かは、保存と同じバッチで確かめ直す。 */
  save(application: ApplicationEntity, key: string) {
    const command = {
      id: application.id,
      expected_revision: application.baseRevision,
      posting_id: application.postingId,
      posting_revision: application.postingRevision,
      candidate_id: application.candidateId,
      candidate: application.candidate,
      applied_on: application.appliedOn,
      stage: application.stage,
      status: application.status,
      evaluations: application.evaluations,
      offer: application.offer,
      response: application.response,
      closed_on: application.closedOn,
      handover: application.handover,
      change: application.change,
      reason: application.reason,
      proposed_by: application.proposedBy,
      approval: application.approval,
      condition_differences: application.conditionDifferences,
      erase_due_on: application.eraseDueOn,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          selects(sql`${application.postingId}`, this.c.var.revisions.employeeId),
        ),
      ],
    })
  }
}
