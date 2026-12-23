import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import {
  recruitmentApplicationRevisions as applications,
  recruitmentPostingRevisions as postings,
} from "@open-base/core/database/schema/talent/recruitment"
import { ApplicationEntity } from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import { applicationRules } from "@open-base/core/talent/recruitment/lib/application-rules"
import { freeTextRules } from "@open-base/core/talent/recruitment/lib/free-text-rules"
import { workingConditionsRules } from "@open-base/core/talent/recruitment/lib/working-conditions-rules"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: applications, target: "recruitment_application" }

const date = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

const employeeId = z.uuid().lowercase()

const candidateSchema = z.strictObject({
  name: z.string().trim().min(1).max(200),
  email: z.email().max(254).nullable(),
  phone: z
    .string()
    .trim()
    .regex(/^\+?[0-9() -]{6,30}$/u)
    .nullable(),
  note: freeTextRules.freeText(2000).nullable(),
})

const evaluationSchema = z.strictObject({
  stage: z.string().trim().min(1).max(100),
  evaluator_id: employeeId,
  recommendation: z.enum(["advance", "undecided", "not_advance"]),
  comment: freeTextRules.freeText(2000).nullable(),
  evaluated_on: date,
})

const offerSchema = z.strictObject({
  conditions: workingConditionsRules.schema,
  starts_on: date,
  response_due_on: date.nullable(),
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
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("responded") }),
  z.strictObject({ type: z.literal("handed_over") }),
  z.strictObject({ type: z.literal("corrected") }),
  z.strictObject({ type: z.literal("cancelled") }),
])

/** 保存した一つの版。依頼の項目と、版ごとに導いた項目を持つ。 */
const recordSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    posting_id: z.uuid().lowercase(),
    posting_revision: z.number().int().min(1).max(2147483647),
    candidate_id: z.uuid().lowercase(),
    candidate: candidateSchema,
    applied_on: date,
    stage: z.string().trim().min(1).max(100),
    status: z.enum(applicationRules.APPLICATION_STATUSES),
    evaluations: z.array(evaluationSchema).max(50),
    offer: offerSchema.nullable(),
    response: z
      .strictObject({
        answer: z.enum(["accepted", "declined"]),
        responded_on: date,
      })
      .nullable(),
    closed_on: date.nullable(),
    handover: z
      .strictObject({
        employee_id: employeeId,
        handed_over_on: date,
      })
      .nullable(),
    change: changeSchema,
    reason: z.string().trim().min(1).max(1000),
    proposed_by: z.uuid().nullable(),
    approval: z
      .strictObject({
        application_number: z.number().int().positive(),
        offer_revision: z.number().int().positive(),
      })
      .nullable(),
    condition_differences: z.array(z.string()).nullable(),
    erase_due_on: z.iso.date().nullable(),
  })
  .refine(applicationRules.isConsistentApplication, "inconsistent application")

type ApplicationRecord = z.infer<typeof recordSchema>

const parse = (row: { snapshot_json: string }) => recordSchema.parse(JSON.parse(row.snapshot_json))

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
    const rows = await this.c.var.revisions.read<ApplicationRecord>(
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
      const revision = row.revision

      const snapshot = omitKeys(row, [
        "record_id",
        "revision",
        "actor_account_id",
        "recorded_at",
        "request_id",
      ])

      const parsed = recordSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })

      return { ...row, approval_payload: ApplicationEntity.approvalPayload(parsed) }
    })
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(applications, {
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

  /** 版を足す。候補者の情報を書ける人かは、保存と同じバッチで確かめ直す。 */
  save(application: ApplicationEntity, key: string) {
    const command = {
      id: application.id,
      expected_revision: application.baseRevision,
      posting_id: application.postingId,
      posting_revision: application.postingRevision,
      candidate_id: application.candidateId,
      candidate: application.candidate,
      applied_on: application.appliedOn,
      stage: application.stage,
      status: application.status,
      evaluations: application.evaluations,
      offer: application.offer,
      response: application.response,
      closed_on: application.closedOn,
      handover: application.handover,
      change: application.change,
      reason: application.reason,
      proposed_by: application.proposedBy,
      approval: application.approval,
      condition_differences: application.conditionDifferences,
      erase_due_on: application.eraseDueOn,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        batchGuard(
          this.c.env.DB,
          selects(sql`${application.postingId}`, this.c.var.revisions.employeeId),
        ),
      ],
    })
  }
}
