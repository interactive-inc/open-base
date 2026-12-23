import { ApplicationError } from "@open-base/core/lib/errors"
import { RegulationAttachmentAdapter } from "@open-base/core/governance/regulation/infrastructure/adapters/regulation-attachment.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, desc, eq, sql, type SQL } from "drizzle-orm"
import { QueryBuilder } from "drizzle-orm/sqlite-core"
import { regulationRevisions as regulations } from "@open-base/core/database/schema/governance/regulation"
import { RegulationEntity } from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import {
  storedRegulationRules,
  type RegulationSnapshot,
} from "@open-base/core/governance/regulation/lib/stored-regulation-rules"
import type { RegulationKind } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: regulations, target: "regulation" }
const parse = (row: { snapshot_json: string }) =>
  storedRegulationRules.schema.parse(JSON.parse(row.snapshot_json))

type RegulationQuery = CatalogQuery &
  Readonly<{
    status?: RegulationSnapshot["status"]
    kind?: RegulationKind
    /** 最後に確定した版の終了日がこの日までの規程に絞る。協定の更新の時期を探すのに使う。 */
    expires_by?: string
  }>

export class RegulationRepository {
  constructor(private readonly c: Context) {}

  /** 検索語は題名に一致させる。下書きの版には、承認に回す本文を付ける。 */
  async list(query: RegulationQuery) {
    const conditions: SQL[] = []

    if (query.status !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.status') = ${query.status}`)
    }

    if (query.kind !== undefined) {
      conditions.push(sql`json_extract(current.snapshot_json, '$.kind') = ${query.kind}`)
    }

    if (query.expires_by !== undefined) {
      conditions.push(
        sql`json_extract(current.snapshot_json, '$.established.effective_until') <= ${query.expires_by}`,
      )
    }

    const rows = await this.c.var.revisions.read<RegulationSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`instr(lower(json_extract(current.snapshot_json, '$.title')), lower(${search})) > 0`,
        scope: conditions.length ? sql.join(conditions, sql` AND `) : undefined,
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

      const parsed = storedRegulationRules.schema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      return { ...row, approval_payload: RegulationEntity.approvalPayloadOf(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(regulations, {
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

  /** 最新の版と、指定した版を一度に読む。版を指定しなければ最新の版だけを読む。 */
  async find(id: string, revision: number | null) {
    const read = (condition: SQL | undefined) =>
      toD1Statement(
        this.c.env.DB,
        new QueryBuilder()
          .select({ revision: regulations.revision, snapshot_json: regulations.snapshotJson })
          .from(regulations)
          .where(and(eq(regulations.recordId, id), condition))
          .orderBy(desc(regulations.revision))
          .limit(1),
      )

    const batch2 = await this.c.env.DB.batch<{ revision: number; snapshot_json: string }>([
      read(undefined),
      read(revision === null ? sql`0` : eq(regulations.revision, revision)),
      ...this.c.var.revisions.access.guards,
    ])

    const head = batch2[0]
    const picked = batch2[1]
    const latest = head?.results[0]
    const chosen = picked?.results[0]

    return {
      head: latest ? parse(latest) : null,
      target: chosen ? parse(chosen) : null,
    }
  }

  /** 版を足し、新しく足す原本をSystemの添付の内容と名前で固定して、同じバッチで紐付ける。 */
  async save(regulation: RegulationEntity, key: string) {
    const references =
      regulation.addedDocuments.length > 0
        ? await new RegulationAttachmentAdapter(this.c).documents({
            added: regulation.addedDocuments,
            accountId: this.c.var.revisions.access.accountId,
            now: this.c.var.revisions.access.now,
          })
        : []

    if (references instanceof ApplicationError) {
      return references
    }

    const command = {
      id: regulation.id,
      expected_revision: regulation.baseRevision,
      kind: regulation.kind,
      title: regulation.title,
      body: regulation.body,
      effective_from: regulation.effectiveFrom,
      effective_until: regulation.effectiveUntil,
      limits: regulation.limits,
      documents: regulation.documents,
      renewal: regulation.renewal,
      amendment_summary: regulation.amendmentSummary,
      change: regulation.change,
      reason: regulation.reason,
      status: regulation.status,
      drafted_by: regulation.draftedBy,
      version: regulation.version,
      established: regulation.established,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references,
    })
  }
}
