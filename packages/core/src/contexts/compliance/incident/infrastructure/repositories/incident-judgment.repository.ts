import { sql } from "drizzle-orm"
import { z } from "zod"
import { incidentJudgmentRevisions as judgments } from "@open-base/core/database/schema/compliance/incident/incidents"
import {
  incidentJudgmentCommandSchema,
  type IncidentJudgmentCommand,
} from "@open-base/core/compliance/incident/domain/incident-command"
import type { IncidentJudgmentEntity } from "@open-base/core/compliance/incident/domain/entities/incident-judgment.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: judgments, target: "incident_judgment" }
const storedSchema = incidentJudgmentCommandSchema.extend({ id: z.uuid() })

/** 保存した版から、記録の識別子として足した事故の識別子を除く。 */
const parse = (row: { snapshot_json: string }): IncidentJudgmentCommand => {
  const { id: _, ...command } = storedSchema.parse(JSON.parse(row.snapshot_json))
  return command
}

export class IncidentJudgmentRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /** 判定のすべての版を、判定した人（記録した人）と時刻とともに返す。読んだ版を監査に残す。 */
  history(incidentId: string) {
    return readCatalogRevisions<IncidentJudgmentCommand & { id: string }>(
      this.c,
      { ...storage, predicate: () => sql`0` },
      { id: incidentId, history: true, offset: 0, limit: 100 },
    )
  }

  /** 同じ冪等キーで記録した版と、事故の判定の最新の版。 */
  async load(incidentId: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, judgments, {
      id: incidentId,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  save(judgment: IncidentJudgmentEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = { id: judgment.snapshot.incident_id, ...judgment.snapshot }
    return saveCatalogRevision(this.c, storage, { command, key, references })
  }
}
