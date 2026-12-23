import { incidentFields } from "@open-base/core/compliance/incident/lib/incident-fields"
import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { incidentJudgmentRevisions as judgments } from "@open-base/core/database/schema/compliance/incident"
import type { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"

const storage = { table: judgments, target: "incident_judgment" }

/** 保存する判定の版。記録の識別子に事故の識別子を使う。 */
const incidentJudgmentRecordSchema = z.strictObject({
  id: z.uuid(),
  incident_id: incidentFields.id,
  expected_revision: incidentFields.revision,
  incident_revision: z.number().int().positive().max(2147483647),
  result: z.enum(["reportable", "not_reportable"]),
  judged_at: incidentFields.instant,
  facts: incidentFields.text(5000),
  evidence: incidentFields.evidence,
  reason: incidentFields.text(3000).nullable(),
})

type IncidentJudgmentRecord = z.infer<typeof incidentJudgmentRecordSchema>

/** 保存した版から、記録の識別子として足した事故の識別子を除く。 */
const parse = (row: { snapshot_json: string }) =>
  omitKeys(incidentJudgmentRecordSchema.parse(JSON.parse(row.snapshot_json)), ["id"])

export class IncidentJudgmentRepository {
  constructor(private readonly c: Context) {}

  /** 判定のすべての版を、判定した人（記録した人）と時刻とともに返す。読んだ版を監査に残す。 */
  history(incidentId: string) {
    return this.c.var.revisions.read<IncidentJudgmentRecord>(
      { ...storage, predicate: () => sql`0` },
      { id: incidentId, history: true, offset: 0, limit: 100 },
    )
  }

  /** 同じ冪等キーで記録した版と、事故の判定の最新の版。 */
  async load(incidentId: string, key: string) {
    const loaded = await this.c.var.revisions.load(judgments, {
      id: incidentId,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 読んだ事故の版が最新のままであることを、保存と同じバッチで確かめる。 */
  save(judgment: IncidentJudgmentEntity, key: string) {
    const command = {
      id: judgment.incidentId,
      incident_id: judgment.incidentId,
      expected_revision: judgment.baseRevision,
      incident_revision: judgment.incidentRevision,
      result: judgment.result,
      judged_at: judgment.judgedAt,
      facts: judgment.facts,
      evidence: judgment.evidence,
      reason: judgment.reason,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        new IncidentRepository(this.c).requireRevision(
          judgment.incidentId,
          judgment.incidentRevision,
        ),
      ],
    })
  }
}
