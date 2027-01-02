import { z } from "zod"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import {
  privacyRequestRevisions as requests,
  privacyRequestVerifications as verifications,
} from "@open-base/core/database/schema/compliance/privacy"
import { PrivacyRequestEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-request.entity"
import { PrivacyRequestValue } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const storage = { table: requests, target: "privacy_request" }

/** 保存する請求の版。 */
const privacyRequestRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  kind: z.enum([
    "disclosure",
    "correction",
    "suspension",
    "erasure",
    "third_party_stop",
    "provision_record_disclosure",
  ]),
  requester: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("person"), person_id: z.string() }),
    z.strictObject({ type: z.literal("employee"), employee_id: z.string() }),
    z.strictObject({
      type: z.literal("unknown"),
      name: z.string(),
      contact: z.string().nullable(),
    }),
  ]),
  agent: z
    .strictObject({
      kind: z.enum(["legal_representative", "delegated_agent"]),
      name: z.string(),
      authority_evidence: z.enum([
        "family_register",
        "guardianship_registration",
        "power_of_attorney",
        "other",
      ]),
    })
    .nullable(),
  scope: z.strictObject({
    description: z.string(),
    categories: z.array(
      z.enum([
        "identity",
        "contact",
        "employment",
        "inquiry",
        "transaction",
        "provision_record",
        "health",
        "other",
      ]),
    ),
  }),
  received_at: z.string(),
  due_on: z.string().nullable(),
  status: z.enum([
    "received",
    "verifying",
    "in_progress",
    "responded",
    "partially_responded",
    "refused",
    "withdrawn",
  ]),
  proposal: z
    .strictObject({
      status: z.enum(["refused", "partially_responded"]),
      non_compliance_reason: z.string(),
    })
    .nullable(),
  response: z
    .strictObject({
      summary: z.string(),
      non_compliance_reason: z.string().nullable(),
      application_number: z.number().nullable(),
    })
    .nullable(),
  reason: z.string(),
})

type PrivacyRequestRecord = z.infer<typeof privacyRequestRecordSchema>

type PrivacyRequestQuery = Omit<CatalogQuery, "search"> &
  Readonly<{
    person_id?: string
    employee_id?: string
    kind?: PrivacyRequestRecord["kind"]
    status?: PrivacyRequestRecord["status"]
  }>

/** 書き込みの前に読む、請求の最新の版と、記録した人と時刻と、本人確認の最後の結果。 */
type PrivacyRequestState = Readonly<{
  request: PrivacyRequestEntity
  revision: number
  recordedAt: string
  actorAccountId: string
  verification: Readonly<{
    requester: "verified" | "failed" | null
    agent: "verified" | "failed" | null
  }>
}>

export class PrivacyRequestRepository {
  constructor(private readonly c: Context) {}

  /**
   * 請求の版を一覧する。請求者、種類、状態で絞り、名前や範囲で検索しない。案を書いた版には承認に回す本文を付ける。
   * 読んだ識別子と版だけを監査に残す。
   */
  async list(query: PrivacyRequestQuery) {
    const page = omitKeys(query, ["person_id", "employee_id", "kind", "status"])

    const field = (path: string, value: string | undefined) =>
      value === undefined ? [] : [sql`json_extract(current.snapshot_json, ${path}) = ${value}`]

    const filters: SQL[] = [
      ...field("$.requester.person_id", query.person_id),
      ...field("$.requester.employee_id", query.employee_id),
      ...field("$.kind", query.kind),
      ...field("$.status", query.status),
    ]

    const rows = await this.c.var.revisions.read<PrivacyRequestRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: filters.length ? sql.join(filters, sql` AND `) : undefined,
      },
      page,
    )

    return rows.map((row) => ({
      ...row,
      approval_payload: PrivacyRequestEntity.from(
        new PrivacyRequestValue({
          id: row.id,
          expected_revision: row.revision - 1,
          kind: row.kind,
          requester: row.requester,
          agent: row.agent,
          scope: row.scope,
          received_at: row.received_at,
          due_on: row.due_on,
          status: row.status,
          proposal: row.proposal,
          response: row.response,
          reason: row.reason,
        }),
      ).approvalPayload,
    }))
  }

  async load(id: string, key: string) {
    const replay = (await this.c.var.revisions.load(requests, { id, key, compare: "latest" }))
      .replay

    return {
      replay: replay ? this.restore(replay) : null,
      state: await this.readState(id),
    }
  }

  /** 請求の最新の版と、本人確認の最後の結果を一度に読む。記録が無ければ null。 */
  async readState(id: string): Promise<PrivacyRequestState | null> {
    const rows = (
      await this.c.env.DB.batch<{
        revision: number
        recorded_at: string
        actor_account_id: string
        snapshot_json: string
        requester_result: string | null
        agent_result: string | null
      }>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT current.revision AS revision, current.recorded_at AS recorded_at,
            current.actor_account_id AS actor_account_id, current.snapshot_json AS snapshot_json,
            ${this.latestVerification(sql`current.record_id`, "requester")} AS requester_result,
            ${this.latestVerification(sql`current.record_id`, "agent")} AS agent_result
          FROM ${requests} current
          WHERE current.record_id = ${id}
          ORDER BY current.revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = rows?.results[0]

    if (!row) {
      return null
    }

    return {
      request: this.restore(row),
      revision: row.revision,
      recordedAt: row.recorded_at,
      actorAccountId: row.actor_account_id,
      verification: {
        requester: this.resultOf(row.requester_result),
        agent: this.resultOf(row.agent_result),
      },
    }
  }

  /** 読んだ版が保存の時にも最新であることを、保存と同じバッチで確かめる文。 */
  requireRevision(id: string, revision: number) {
    return batchGuard(
      this.c.env.DB,
      sql`(SELECT max(${requests.revision}) FROM ${requests} WHERE ${requests.recordId} = ${id}) = ${revision}`,
    )
  }

  save(request: PrivacyRequestEntity, key: string) {
    const command = {
      id: request.id,
      expected_revision: request.baseRevision,
      kind: request.kind,
      requester: request.requester,
      agent: request.agent,
      scope: request.scope,
      received_at: request.receivedAt,
      due_on: request.dueOn,
      status: request.status,
      proposal: request.proposal,
      response: request.response,
      reason: request.reason,
    }

    return this.c.var.revisions.save(storage, { command, key })
  }

  /** 請求の対象（請求者か代理人）の、最後の本人確認の結果。記録した順で最後のものを使う。 */
  private latestVerification(requestId: SQL, subject: "requester" | "agent") {
    return sql`(SELECT json_extract(v.snapshot_json, '$.result') FROM ${verifications} v
      WHERE json_extract(v.snapshot_json, '$.request_id') = ${requestId}
        AND json_extract(v.snapshot_json, '$.subject') = ${subject}
      ORDER BY v.rowid DESC LIMIT 1)`
  }

  private resultOf(value: string | null) {
    return value === "verified" || value === "failed" ? value : null
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return PrivacyRequestEntity.from(
      new PrivacyRequestValue(privacyRequestRecordSchema.parse(JSON.parse(stored.snapshot_json))),
    )
  }
}
