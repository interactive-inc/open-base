import { IncidentRepository } from "@open-base/core/compliance/incident/infrastructure/repositories/incident.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import { z } from "zod"
import { incidentJudgmentRevisions as judgments } from "@open-base/core/database/schema/compliance/incident"
import { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"

const storage = { table: judgments, target: "incident_judgment" }

/** 保存する判定の版。記録の識別子に事故の識別子を使う。 */
const incidentJudgmentRecordSchema = z.strictObject({
  id: z.string(),
  incident_id: z.string(),
  expected_revision: z.number(),
  incident_revision: z.number(),
  result: z.enum(["reportable", "not_reportable"]),
  judged_at: z.string(),
  facts: z.string(),
  evidence: z.array(
    z.strictObject({ type: z.enum(["audit_event", "observability"]), id: z.string() }),
  ),
  reason: z.string().nullable(),
})

type IncidentJudgmentRecord = z.infer<typeof incidentJudgmentRecordSchema>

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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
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

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = incidentJudgmentRecordSchema.parse(JSON.parse(stored.snapshot_json))

    return IncidentJudgmentEntity.from(new IncidentJudgmentChange(omitKeys(row, ["id"])))
  }
}
