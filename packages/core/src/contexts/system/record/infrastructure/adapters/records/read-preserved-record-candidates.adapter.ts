import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type DecisionTaskCandidateSnapshot,
  RestoreDecisionTaskCandidateSnapshotService,
} from "@open-base/core/system/workflow/domain/services/restore-decision-task-candidate-snapshot.service"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { z } from "zod"

const restoreDecisionTaskCandidateSnapshotService =
  new RestoreDecisionTaskCandidateSnapshotService()

const taskSchema = z.object({
  taskKey: z.string().min(1).max(100),
  round: z.number().int().positive(),
})
const snapshotSchema = z
  .object({
    candidates: z.array(
      taskSchema
        .extend({
          candidate: z
            .object({ eligibleFrom: z.number().int().nullable(), resolvedAt: z.number().int() })
            .passthrough(),
        })
        .strict(),
    ),
    exclusions: z.array(
      taskSchema
        .extend({
          accountId: zAccountId,
          reason: z.enum(["creator", "subject", "policy"]),
        })
        .strict(),
    ),
  })
  .strict()
function snapshotSql(caseId: string) {
  return sql`SELECT json_object(
  'candidates', (SELECT json_group_array(json_object(
    'taskKey',task_key,'round',round,'candidate',json_object(
      'accountId',candidate_account_id,'source',source,'evidenceContext',evidence_context,
      'evidenceKind',evidence_kind,'evidenceId',evidence_id,'evidenceVersion',evidence_version,
      'eligibilityDigest',eligibility_digest,'eligibleFrom',eligible_from,'resolvedAt',resolved_at)))
    FROM (SELECT * FROM system_decision_task_candidates WHERE case_id=${caseId} ORDER BY task_key,round,candidate_account_id,source)),
  'exclusions', (SELECT json_group_array(json_object(
    'taskKey',task_key,'round',round,'accountId',excluded_account_id,'reason',reason))
    FROM (SELECT * FROM system_decision_task_exclusions WHERE case_id=${caseId} ORDER BY task_key,round,excluded_account_id))
) AS snapshot`
}

/** 全判断回の候補資格と除外理由を、資格所有元の意味を解釈せず復元する。 */
export class ReadPreservedRecordCandidatesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(caseId: string) {
    try {
      const snapshot = await toD1Statement(this.c.env.DB, snapshotSql(caseId)).first<string>(
        "snapshot",
      )

      if (snapshot === null) {
        return new Error("record candidate evidence is unavailable")
      }

      const parsed = snapshotSchema.safeParse(JSON.parse(snapshot))

      if (!parsed.success) {
        return new Error("record candidate evidence is invalid")
      }

      const candidates: Array<
        Readonly<{ taskKey: string; round: number; candidate: DecisionTaskCandidateSnapshot }>
      > = []

      for (const row of parsed.data.candidates) {
        const candidate = restoreDecisionTaskCandidateSnapshotService.restore({
          ...row.candidate,
          eligibleFrom:
            row.candidate.eligibleFrom === null ? null : new Date(row.candidate.eligibleFrom),
          resolvedAt: new Date(row.candidate.resolvedAt),
        })

        if (candidate instanceof Error) {
          return candidate
        }

        candidates.push({ taskKey: row.taskKey, round: row.round, candidate })
      }

      return Object.freeze({
        candidates: Object.freeze(
          candidates.map((row) => ({
            taskKey: row.taskKey,
            round: row.round,
            accountId: row.candidate.accountId,
            source: row.candidate.source,
            evidenceContext: row.candidate.evidenceContext,
            evidenceKind: row.candidate.evidenceKind,
            evidenceId: row.candidate.evidenceId,
            evidenceVersion: row.candidate.evidenceVersion,
            eligibilityDigest: row.candidate.eligibilityDigest,
            eligibleFrom: row.candidate.eligibleFrom,
            resolvedAt: row.candidate.resolvedAt,
          })),
        ),
        exclusions: Object.freeze(parsed.data.exclusions),
        guard: toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${snapshotSql(caseId)}) current WHERE current.snapshot=${snapshot}
        ) THEN 1 ELSE json_extract('{}','record_candidate_evidence_changed') END`,
        ),
      })
    } catch (cause) {
      return new Error("record candidate evidence is unavailable", { cause })
    }
  }
}
