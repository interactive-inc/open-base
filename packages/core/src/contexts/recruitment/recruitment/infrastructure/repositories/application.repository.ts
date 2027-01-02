import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { SystemAttachmentEvidence } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-evidence"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { and, sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import {
  recruitmentApplicationRevisions as applications,
  recruitmentPostingRevisions as postings,
  recruitmentErasures as erasures,
} from "@open-base/core/database/schema/recruitment/recruitment"
import { ApplicationChangeValue } from "@open-base/core/recruitment/recruitment/domain/values/application-change.value"
import { ApplicationEntity } from "@open-base/core/recruitment/recruitment/domain/entities/application.entity"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: applications, target: "recruitment_application" }

const conditionsSchema = z.strictObject({
  employer: z.string(),
  duties: z.string(),
  duties_scope: z.string(),
  work_place: z.string(),
  work_place_scope: z.string(),
  contract: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("indefinite") }),
    z.strictObject({
      type: z.literal("fixed"),
      term: z.string(),
      renewal: z.string(),
      renewal_limit: z.string().nullable(),
      conversion: z.string().nullable(),
    }),
  ]),
  part_time: z.boolean(),
  dispatch: z.boolean(),
  trial_period: z.string().nullable(),
  hours: z.string(),
  holidays: z.string(),
  wages: z.string(),
  insurance: z.string(),
  smoking: z.string(),
  non_regular: z
    .strictObject({
      pay_raise: z.boolean(),
      retirement_allowance: z.boolean(),
      bonus: z.boolean(),
      consultation_contact: z.string(),
      treatment_explanation: z.string(),
    })
    .nullable(),
})

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("applied") }),
  z.strictObject({ type: z.literal("evaluated") }),
  z.strictObject({ type: z.literal("advanced") }),
  z.strictObject({ type: z.literal("rejected") }),
  z.strictObject({ type: z.literal("withdrawn") }),
  z.strictObject({ type: z.literal("offer_proposed") }),
  z.strictObject({
    type: z.literal("offered"),
    application_number: z.number(),
  }),
  z.strictObject({ type: z.literal("responded") }),
  z.strictObject({ type: z.literal("handed_over") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("cancelled") }),
])

/** 保存した一つの版。依頼の項目と、版ごとに導いた項目を持つ。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  posting_id: z.string(),
  posting_revision: z.number(),
  candidate_id: z.string(),
  documents: z
    .array(
      z.strictObject({
        attachment_id: z.uuid().lowercase(),
        sha256: z.string().regex(/^[a-f0-9]{64}$/),
      }),
    )
    .min(1)
    .max(10)
    .refine(
      (items) => new Set(items.map((item) => item.attachment_id)).size === items.length,
      "duplicate document",
    )
    .optional(),
  candidate: z.strictObject({
    name: z.string(),
    email: z.string().nullable(),
    phone: z.string().nullable(),
    note: z.string().nullable(),
  }),
  applied_on: z.string(),
  stage: z.string(),
  status: z.enum([
    "screening",
    "offer_proposed",
    "offered",
    "accepted",
    "handed_over",
    "rejected",
    "declined",
    "withdrawn",
    "cancelled",
  ]),
  evaluations: z.array(
    z.strictObject({
      stage: z.string(),
      evaluator_id: z.string(),
      recommendation: z.enum(["advance", "undecided", "not_advance"]),
      comment: z.string().nullable(),
      evaluated_on: z.string(),
    }),
  ),
  offer: z
    .strictObject({
      conditions: conditionsSchema,
      starts_on: z.string(),
      response_due_on: z.string().nullable(),
    })
    .nullable(),
  response: z
    .strictObject({ answer: z.enum(["accepted", "declined"]), responded_on: z.string() })
    .nullable(),
  closed_on: z.string().nullable(),
  handover: z.strictObject({ employee_id: z.string(), handed_over_on: z.string() }).nullable(),
  change: changeSchema,
  reason: z.string(),
  proposed_by: z.string().nullable(),
  approval: z
    .strictObject({ application_number: z.number(), offer_revision: z.number() })
    .nullable(),
  condition_differences: z.array(z.string()).nullable(),
  erase_due_on: z.string().nullable(),
})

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

  async list(
    query: CatalogQuery & { response_due_by?: string; handover_due_by?: string; handover?: "true" },
  ) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.candidate_id')=${search} OR json_extract(current.snapshot_json,'$.posting_id')=${search} OR json_extract(current.snapshot_json,'$.status')=${search} OR instr(lower(json_extract(current.snapshot_json,'$.candidate.name')),lower(${search}))>0`,
        scope: and(
          query.response_due_by
            ? sql`json_extract(current.snapshot_json,'$.status')='offered' AND json_extract(current.snapshot_json,'$.offer.response_due_on')<=${query.response_due_by}`
            : undefined,
          query.handover
            ? sql`json_extract(current.snapshot_json,'$.status')='handed_over'`
            : undefined,
          query.handover_due_by
            ? sql`json_extract(current.snapshot_json,'$.status')='accepted' AND json_extract(current.snapshot_json,'$.offer.starts_on')<=${query.handover_due_by}`
            : undefined,
          selects(
            sql`json_extract(current.snapshot_json, '$.posting_id')`,
            this.c.var.revisions.employeeId,
          ),
        ),
      },
      query,
    )

    if (query.handover) {
      return rows.map((row) => {
        const item = rowSchema.parse({
          ...omitKeys(row, [
            "record_id",
            "revision",
            "actor_account_id",
            "recorded_at",
            "request_id",
          ]),
          expected_revision: row.revision - 1,
        })

        return {
          id: row.record_id,
          revision: row.revision,
          handover: item.handover,
          starts_on: item.offer?.starts_on,
          conditions: item.offer?.conditions,
          responded_on: item.response?.responded_on,
        }
      })
    }

    return rows.map((row) => {
      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const application = this.toEntity({ ...snapshot, expected_revision: row.revision - 1 })

      return { ...row, approval_payload: application.approvalPayload }
    })
  }

  /**
   * 本人に開示する応募の経過。選考の担当は現在の求人、当初の条件は応募時に示した版で確かめる。
   * 評価、内定案、入社後の引き渡し、自由記述は対象にしない。版を丸ごと返さない。
   */
  async candidateDisclosure(
    candidateId: string,
    page: Readonly<{ offset: number; limit: number }>,
  ) {
    const selected = selects(sql`shown.record_id`, this.c.var.revisions.employeeId)

    const batch = await this.c.env.DB.batch<{
      record_id: string
      revision: number
      snapshot_json: string
      posting_name: string
      conditions_json: string
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`
        SELECT application.record_id, application.revision, application.snapshot_json,
          json_extract(shown.snapshot_json,'$.name') AS posting_name,
          json_extract(shown.snapshot_json,'$.conditions') AS conditions_json
        FROM ${applications} application JOIN ${postings} shown
          ON shown.record_id = json_extract(application.snapshot_json,'$.posting_id')
          AND shown.revision = json_extract(application.snapshot_json,'$.posting_revision')
        WHERE json_extract(application.snapshot_json,'$.candidate_id') = ${candidateId}
          AND NOT EXISTS (SELECT 1 FROM ${erasures} WHERE ${erasures.candidateId} = ${candidateId})
          AND ${selected}
          AND json_extract(application.snapshot_json,'$.change.type')
            IN ('applied','advanced','corrected','withdrawn','rejected','offered','responded','cancelled')
          AND json_extract(application.snapshot_json,'$.status')
            IN ('screening','offered','accepted','declined','withdrawn','rejected','cancelled')
        ORDER BY application.record_id, application.revision LIMIT ${page.limit} OFFSET ${page.offset}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const result = batch[0]

    if (!result) {
      throw new Error("recruitment_disclosure_unavailable")
    }

    const rows = result.results.map((row) => {
      const item = rowSchema.parse(JSON.parse(row.snapshot_json))

      return {
        id: row.record_id,
        revision: row.revision,
        candidate_id: item.candidate_id,
        candidate: {
          name: item.candidate.name,
          email: item.candidate.email,
          phone: item.candidate.phone,
        },
        applied_on: item.applied_on,
        status: item.status,
        closed_on: item.closed_on,
        posting_id: item.posting_id,
        posting_revision: item.posting_revision,
        posting_name: row.posting_name,
        posting_conditions: conditionsSchema.parse(JSON.parse(row.conditions_json)),
        offer:
          item.approval && ["offered", "accepted", "declined"].includes(item.status)
            ? item.offer
            : null,
        response: item.response,
      }
    })

    await this.c.var.revisions.access.disclose(
      "recruitment_application_disclosure",
      rows.map((row) => ({ id: row.id, revision: row.revision })),
    )

    return rows
  }

  /** 応募の版と今の担当を確認する。開示の監査の直前にも同じ条件を検査する。 */
  async document(id: string, revision: number, attachmentId: string) {
    const selected = selects(
      sql`json_extract(candidate.snapshot_json,'$.posting_id')`,
      this.c.var.revisions.employeeId,
    )

    const source = sql`FROM ${applications} candidate, json_each(candidate.snapshot_json,'$.documents') document
       WHERE candidate.record_id=${id} AND candidate.revision=${revision}
         AND json_extract(document.value,'$.attachment_id')=${attachmentId} AND ${selected}`

    const rows = await this.c.env.DB.batch<{ sha256: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(document.value,'$.sha256') AS sha256 ${source}`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const row = rows[0]?.results[0]

    return row
      ? {
          reference: { attachment_id: attachmentId, sha256: row.sha256 },
          guard: batchGuard(this.c.env.DB, sql`EXISTS(SELECT 1 ${source})`),
        }
      : null
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(applications, {
      id,
      key,
      compare: "latest",
    })

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
      recordedAt: loaded.current?.recorded_at ?? null,
    }
  }

  /** 版を足す。候補者の情報を書ける人かは、保存と同じバッチで確かめ直す。 */
  async save(application: ApplicationEntity, key: string) {
    const references: D1PreparedStatement[] = []
    const documents = application.version.documents

    if (documents && application.revision === 1) {
      const access = this.c.var.revisions.access

      const prepared = await new SystemAttachmentEvidence(this.c).prepare({
        attachmentIds: documents.map((item) => item.attachment_id),
        ownerAccountId: access.accountId,
        linkedAttachmentIds: new Set(),
        at: access.now,
      })

      if (prepared instanceof Error) {
        return prepared.kind === "unavailable" || prepared.kind === "unexpected"
          ? new UnavailableError("recruitment_document_unavailable", undefined, { cause: prepared })
          : new ConflictError("recruitment_document_invalid", undefined, { cause: prepared })
      }

      // 鍵を消した後も添付の名前は残る。個人名を含む名前は最初から受け取らない。
      const digests = new Map(documents.map((item) => [item.attachment_id, item.sha256]))

      if (
        prepared.evidence.some(
          (item) =>
            digests.get(item.id) !== item.sha256 ||
            !/^(resume|application|portfolio)(-[1-9])?\.pdf$/.test(item.fileName) ||
            item.contentType !== "application/pdf",
        )
      ) {
        return new ConflictError("recruitment_document_invalid")
      }

      references.push(...prepared.guards, ...prepared.effects)
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(application),
      key,
      references: [
        ...references,
        batchGuard(
          this.c.env.DB,
          selects(sql`${application.version.posting_id}`, this.c.var.revisions.employeeId),
        ),
      ],
    })
  }

  private toRow(application: ApplicationEntity): z.infer<typeof rowSchema> {
    return {
      id: application.version.id,
      expected_revision: application.version.expected_revision,
      posting_id: application.version.posting_id,
      posting_revision: application.version.posting_revision,
      candidate_id: application.version.candidate_id,
      documents: application.version.documents,
      candidate: application.version.candidate,
      applied_on: application.version.applied_on,
      stage: application.version.stage,
      status: application.version.status,
      evaluations: application.version.evaluations,
      offer: application.version.offer,
      response: application.version.response,
      closed_on: application.version.closed_on,
      handover: application.version.handover,
      change: application.version.change,
      reason: application.version.reason,
      proposed_by: application.proposedBy,
      approval: application.approval,
      condition_differences: application.conditionDifferences,
      erase_due_on: application.eraseDueOn,
    }
  }

  private restore(row: Readonly<{ snapshot_json: string }>) {
    return this.toEntity(JSON.parse(row.snapshot_json))
  }

  private toEntity(stored: unknown) {
    const row = rowSchema.parse(stored)

    return new ApplicationEntity({
      version: new ApplicationChangeValue(
        omitKeys(row, ["proposed_by", "approval", "condition_differences", "erase_due_on"]),
      ),
      proposedBy: row.proposed_by,
      approval: row.approval,
      conditionDifferences: row.condition_differences,
      eraseDueOn: row.erase_due_on,
    })
  }
}
