import { EmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/employee-directory"
import { chunksOf } from "@open-base/core/lib/utils"
import { ApplicationError, ConflictError, UnprocessableError } from "@open-base/core/lib/errors"
import type { BatchStatement } from "@open-base/core/lib/database/batch-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, desc, eq } from "drizzle-orm"
import { reviewCycles } from "@open-base/core/database/schema/talent/review"
import type { ReviewCommandValue } from "@open-base/core/talent/review/domain/values/review-command.value"
import { z } from "zod"
import { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 保存したJSONの形。内容の検証はEntityが行う。 */
const rowSchema = z.strictObject({
  id: z.string(),
  name: z.string(),
  starts_on: z.string(),
  ends_on: z.string(),
  target_employee_ids: z.array(z.string()).optional(),
  evaluation_policy: z.unknown().optional(),
  goals_procedure_key: z.string(),
  evaluation_procedure_key: z.string(),
  created_by_account_id: z.string(),
  created_at: z.string(),
})

/** 評価期間の保存と読み取り。期間は作成後に変えない。 */
export class ReviewCycleRepository {
  constructor(private readonly c: Context) {}

  async find(id: string) {
    const row = (
      await this.c.var.database
        .select({ snapshotJson: reviewCycles.snapshotJson })
        .from(reviewCycles)
        .where(eq(reviewCycles.id, id))
        .limit(1)
    )[0]

    return row === undefined ? null : this.toEntity(row.snapshotJson)
  }

  async list(limit = 50, offset = 0) {
    const rows = await this.c.var.database
      .select({ snapshotJson: reviewCycles.snapshotJson })
      .from(reviewCycles)
      .orderBy(desc(reviewCycles.createdAt), asc(reviewCycles.id))
      .limit(limit)
      .offset(offset)

    const records = []

    for (const row of rows) {
      const record = this.toEntity(row.snapshotJson)

      if (record instanceof ApplicationError) {
        return record
      }

      records.push(record)
    }

    return records
  }

  private async findByIdempotencyKey(accountId: string, key: string) {
    const row = (
      await this.c.var.database
        .select({
          commandDigest: reviewCycles.commandDigest,
          snapshotJson: reviewCycles.snapshotJson,
        })
        .from(reviewCycles)
        .where(
          and(eq(reviewCycles.createdByAccountId, accountId), eq(reviewCycles.idempotencyKey, key)),
        )
        .limit(1)
    )[0]

    return row ?? null
  }

  async save(
    accountId: string,
    cycle: ReviewCycleEntity,
    command: ReviewCommandValue,
    statements: ReadonlyArray<BatchStatement>,
  ) {
    const db = this.c.env.DB
    const guards = this.c.var.revisions.access.guards
    const prior = await this.findByIdempotencyKey(accountId, command.idempotencyKey)

    if (prior !== null) {
      if (!command.hasDigest(prior.commandDigest)) {
        return new ConflictError("idempotency_key_reused")
      }

      await db.batch([...guards])

      return this.toEntity(prior.snapshotJson)
    }

    if (cycle.targetEmployeeIds) {
      const directory = new EmployeeDirectory(this.c)

      for (const ids of chunksOf(cycle.targetEmployeeIds, 80)) {
        if (!(await directory.active(ids))) {
          return new ConflictError("inactive_review_target")
        }
      }
    }

    try {
      await db.batch([
        ...guards,
        ...statements.map((statement) => toD1Statement(db, statement)),
        toD1Statement(
          db,
          this.c.var.database.insert(reviewCycles).values({
            id: cycle.id,
            snapshotJson: JSON.stringify(this.toRow(cycle)),
            createdByAccountId: accountId,
            idempotencyKey: command.idempotencyKey,
            commandDigest: command.digest,
            reason: command.reason,
            createdAt: cycle.createdAt,
          }),
        ),
      ])
    } catch (error) {
      const replay = await this.findByIdempotencyKey(accountId, command.idempotencyKey)

      if (replay !== null && command.hasDigest(replay.commandDigest)) {
        await db.batch([...guards])

        return this.toEntity(replay.snapshotJson)
      }

      return new ConflictError("cycle_write_conflict", undefined, { cause: error })
    }

    return cycle
  }

  private toEntity(snapshotJson: string): ReviewCycleEntity | UnprocessableError {
    const row = rowSchema.safeParse(JSON.parse(snapshotJson))

    if (!row.success) {
      return new UnprocessableError("invalid_review_period", undefined, { cause: row.error })
    }

    return ReviewCycleEntity.create({
      id: row.data.id,
      name: row.data.name,
      startsOn: row.data.starts_on,
      endsOn: row.data.ends_on,
      targetEmployeeIds: row.data.target_employee_ids,
      evaluationPolicy: row.data.evaluation_policy,
      goalsProcedureKey: row.data.goals_procedure_key,
      evaluationProcedureKey: row.data.evaluation_procedure_key,
      createdByAccountId: row.data.created_by_account_id,
      createdAt: row.data.created_at,
    })
  }

  private toRow(cycle: ReviewCycleEntity): z.infer<typeof rowSchema> {
    return {
      id: cycle.id,
      name: cycle.name,
      starts_on: cycle.startsOn,
      ends_on: cycle.endsOn,
      target_employee_ids: cycle.targetEmployeeIds?.slice(),
      evaluation_policy: cycle.evaluationPolicy,
      goals_procedure_key: cycle.goalsProcedureKey,
      evaluation_procedure_key: cycle.evaluationProcedureKey,
      created_by_account_id: cycle.createdByAccountId,
      created_at: cycle.createdAt,
    }
  }
}
