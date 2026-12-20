import { sql, type SQL } from "drizzle-orm"
import {
  privacyRequestRevisions as requests,
  privacyRequestVerifications as verifications,
} from "@open-base/core/database/schema/compliance/privacy/privacy"
import {
  privacyRequestCommandSchema,
  type PrivacyRequestCommand,
  type PrivacyRequestKind,
  type PrivacyRequestStatus,
} from "@open-base/core/compliance/privacy/domain/privacy-command"
import { privacyApprovalPayloadOf } from "@open-base/core/compliance/privacy/domain/privacy-approval"
import type { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import type { PrivacyVerificationState } from "@open-base/core/compliance/privacy/domain/policies/is-identity-verified.policy"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: requests, target: "privacy_request" }
const parse = (row: { snapshot_json: string }) =>
  privacyRequestCommandSchema.parse(JSON.parse(row.snapshot_json))

/** 請求の対象（請求者か代理人）の、最後の本人確認の結果。記録した順で最後のものを使う。 */
export function latestVerification(requestId: SQL, subject: "requester" | "agent") {
  return sql`(SELECT json_extract(v.snapshot_json, '$.result') FROM ${verifications} v
    WHERE json_extract(v.snapshot_json, '$.request_id') = ${requestId}
      AND json_extract(v.snapshot_json, '$.subject') = ${subject}
    ORDER BY v.rowid DESC LIMIT 1)`
}

export type PrivacyRequestQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    person_id?: string
    employee_id?: string
    kind?: PrivacyRequestKind
    status?: PrivacyRequestStatus
  }>

/** 書き込みの前に読む、請求の最新の版と、記録した人と時刻と、本人確認の最後の結果。 */
export type PrivacyRequestState = Readonly<{
  request: PrivacyRequestCommand
  revision: number
  recordedAt: string
  actorAccountId: string
  verification: PrivacyVerificationState
}>

const result = (value: unknown) => (value === "verified" || value === "failed" ? value : null)

export class PrivacyRequestRepository {
  constructor(private readonly c: CatalogStorageContext) {}

  /**
   * 請求の版を一覧する。請求者、種類、状態で絞り、名前や範囲で検索しない。案を書いた版には承認に回す本文を付ける。
   * 読んだ識別子と版だけを監査に残す。
   */
  async list(query: PrivacyRequestQuery) {
    const { person_id, employee_id, kind, status, ...page } = query
    const field = (path: string, value: string | undefined) =>
      value === undefined ? [] : [sql`json_extract(current.snapshot_json, ${path}) = ${value}`]
    const filters: SQL[] = [
      ...field("$.requester.person_id", person_id),
      ...field("$.requester.employee_id", employee_id),
      ...field("$.kind", kind),
      ...field("$.status", status),
    ]
    const rows = await readCatalogRevisions<PrivacyRequestCommand>(
      this.c,
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )
    return rows.map((row) => ({
      ...row,
      approval_payload: privacyApprovalPayloadOf({
        id: row.record_id,
        expected_revision: row.revision - 1,
        kind: row.kind,
        proposal: row.proposal,
      }),
    }))
  }

  async load(id: string, key: string) {
    const { replay } = await loadCatalogRevision(this.c, requests, { id, key, compare: "latest" })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      state: await this.readState(id),
    }
  }

  /** 請求の最新の版と、本人確認の最後の結果を一度に読む。記録が無ければ null。 */
  async readState(id: string): Promise<PrivacyRequestState | null> {
    const [rows] = await this.c.db.batch<{
      revision: number
      recorded_at: string
      actor_account_id: string
      snapshot_json: string
      requester_result: string | null
      agent_result: string | null
    }>([
      toD1Statement(
        this.c.db,
        sql`SELECT current.revision AS revision, current.recorded_at AS recorded_at,
            current.actor_account_id AS actor_account_id, current.snapshot_json AS snapshot_json,
            ${latestVerification(sql`current.record_id`, "requester")} AS requester_result,
            ${latestVerification(sql`current.record_id`, "agent")} AS agent_result
          FROM ${requests} current
          WHERE current.record_id = ${id}
          ORDER BY current.revision DESC LIMIT 1`,
      ),
      ...this.c.guards,
    ])
    const row = rows?.results[0]
    if (!row) return null
    return {
      request: parse(row),
      revision: row.revision,
      recordedAt: row.recorded_at,
      actorAccountId: row.actor_account_id,
      verification: { requester: result(row.requester_result), agent: result(row.agent_result) },
    }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.db,
      sql`(SELECT max(${requests.revision}) FROM ${requests} WHERE ${requests.recordId} = ${id}) = ${revision}`,
    )
  }

  save(request: PrivacyRequestEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, { command: request.snapshot, key, references })
  }
}
