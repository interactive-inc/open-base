import {
  WrittenResolutionValue,
  type StoredWrittenResolutionCommand,
} from "@open-base/core/governance/resolution/domain/values/written-resolution.value"
import { type MeetingBody } from "@open-base/core/governance/resolution/lib/meeting-body-rules"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { resolutionWrittenRevisions as proposals } from "@open-base/core/database/schema/governance/resolution/resolutions"
import type {
  WrittenResolutionEntity,
  WrittenResolutionVersion,
} from "@open-base/core/governance/resolution/domain/entities/written-resolution.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: proposals, target: "resolution_written" }
const parse = (row: { snapshot_json: string }) =>
  WrittenResolutionValue.storedWrittenResolutionSchema.parse(JSON.parse(row.snapshot_json))

export class WrittenResolutionRepository {
  constructor(private readonly c: Context) {}

  /** 提案の最新の版か、一つの提案のすべての版を返す。会議体で絞る。読んだ識別子と版を監査に残す。 */
  list(
    query: Readonly<{
      id?: string
      body?: MeetingBody
      history: boolean
      offset: number
      limit: number
    }>,
  ) {
    const body = query.body
    const page = omitKeys(query, ["body"])
    const filters: SQL[] =
      body === undefined ? [] : [sql`json_extract(current.snapshot_json, '$.body') = ${body}`]
    return this.c.var.revisions.read<StoredWrittenResolutionCommand>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
  }

  /** 提案の最新の版。記録が無ければ null。書込みの前に確かめるための読み取りで、監査には残さない。 */
  async readLatest(id: string): Promise<WrittenResolutionVersion | null> {
    const result = (
      await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
        toD1Statement(
          this.c.env.DB,
          new QueryBuilder()
            .select({ revision: proposals.revision, snapshot_json: proposals.snapshotJson })
            .from(proposals)
            .where(eq(proposals.recordId, id))
            .orderBy(desc(proposals.revision))
            .limit(1),
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]
    const row = result?.results[0]
    return row ? { revision: row.revision, snapshot: parse(row) } : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(proposals, {
      id,
      key,
      compare: "latest",
    })
    const replay = loaded.replay
    const current = loaded.current
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? { revision: current.revision, snapshot: parse(current) } : null,
    }
  }

  save(proposal: WrittenResolutionEntity, key: string, references: readonly D1PreparedStatement[]) {
    const command = {
      frozen: proposal.frozen,
      articles_revision: proposal.articlesRevision,
      id: proposal.id,
      expected_revision: proposal.baseRevision,
      body: proposal.body,
      proposed_on: proposal.proposedOn,
      proposer: proposal.proposer,
      subject: proposal.subject,
      content: proposal.content,
      targets: proposal.targets,
      auditors: proposal.auditors,
      status: proposal.status,
      reason: proposal.reason,
    }
    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }
}
