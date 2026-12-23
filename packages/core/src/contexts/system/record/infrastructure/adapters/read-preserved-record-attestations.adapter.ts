import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type HumanAttestationSnapshot,
  RestoreHumanAttestationSnapshotService,
} from "@open-base/core/system/workflow/domain/services/restore-human-attestation-snapshot.service"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

const restoreHumanAttestationSnapshotService = new RestoreHumanAttestationSnapshotService()

function snapshotSql(caseId: string) {
  return sql`SELECT json_group_array(json_object(
  'id',id,'caseId',case_id,'taskKey',task_key,'round',round,
  'actorAccountId',actor_account_id,'representedAccountId',represented_account_id,
  'delegationId',delegation_id,'action',action,'proposalDigest',proposal_digest,
  'comment',comment,'decidedAt',decided_at)) AS snapshot FROM (
  SELECT * FROM system_human_attestations WHERE case_id=${caseId} ORDER BY decided_at,id
)`
}
const rowsSchema = z.array(z.object({ decidedAt: z.number().int() }).passthrough())

/** 判断対象のdigestを含む承認証明を復元し、出力までの全項目の変更を検出する。 */
export class ReadPreservedRecordAttestationsAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async read(input: Readonly<{ caseId: string; proposalDigest: string }>) {
    try {
      const snapshot = await toD1Statement(this.c.env.DB, snapshotSql(input.caseId)).first<string>(
        "snapshot",
      )

      if (snapshot === null) {
        return new Error("record attestations are unavailable")
      }

      const rows = rowsSchema.safeParse(JSON.parse(snapshot))

      if (!rows.success) {
        return new Error("record attestations are invalid")
      }

      const attestations: HumanAttestationSnapshot[] = []

      for (const row of rows.data) {
        const attestation = restoreHumanAttestationSnapshotService.restore({
          ...row,
          decidedAt: new Date(row.decidedAt),
        })

        if (attestation instanceof Error) {
          return attestation
        }

        if (attestation.proposalDigest !== input.proposalDigest) {
          return new Error("record attestation does not match executed proposal")
        }

        attestations.push(attestation)
      }

      return Object.freeze({
        attestations: Object.freeze(
          attestations.map((attestation) => ({
            id: attestation.id,
            caseId: attestation.caseId,
            taskKey: attestation.taskKey,
            round: attestation.round,
            actorAccountId: attestation.actorAccountId,
            representedAccountId: attestation.representedAccountId,
            delegationId: attestation.delegationId,
            action: attestation.action,
            proposalDigest: attestation.proposalDigest,
            comment: attestation.comment,
            decidedAt: attestation.decidedAt,
          })),
        ),
        guard: toD1Statement(
          this.c.env.DB,
          sql`SELECT CASE WHEN EXISTS (
          SELECT 1 FROM (${snapshotSql(input.caseId)}) current WHERE current.snapshot=${snapshot}
        ) THEN 1 ELSE json_extract('{}','record_attestations_changed') END`,
        ),
      })
    } catch (cause) {
      return new Error("record attestations are unavailable", { cause })
    }
  }
}
