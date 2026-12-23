import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import {
  recruitmentApplicationRevisions as applications,
  recruitmentPostingRevisions as postings,
} from "@open-base/core/database/schema/talent/recruitment"
import { ApplicationChangeValue } from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import { ApplicationEntity } from "@open-base/core/talent/recruitment/domain/entities/application.entity"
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

  async list(query: CatalogQuery) {
    const rows = await this.c.var.revisions.read<z.infer<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.candidate_id')=${search} OR json_extract(current.snapshot_json,'$.posting_id')=${search} OR json_extract(current.snapshot_json,'$.status')=${search} OR instr(lower(json_extract(current.snapshot_json,'$.candidate.name')),lower(${search}))>0`,
        scope: selects(
          sql`json_extract(current.snapshot_json, '$.posting_id')`,
          this.c.var.revisions.employeeId,
        ),
      },
      query,
    )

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
  save(application: ApplicationEntity, key: string) {
    return this.c.var.revisions.save(storage, {
      command: this.toRow(application),
      key,
      references: [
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
