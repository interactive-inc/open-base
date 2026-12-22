import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, asc, desc, eq } from "drizzle-orm"
import { reviewCycles } from "@open-base/core/database/schema/talent/review/review"
import type { ReviewCommand } from "@open-base/core/talent/review/interface/ports/review-context"
import { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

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
    return row === undefined ? null : ReviewCycleEntity.create(JSON.parse(row.snapshotJson))
  }
  async list(limit = 50, offset = 0) {
    const rows = await this.c.var.database
      .select({ snapshotJson: reviewCycles.snapshotJson })
      .from(reviewCycles)
      .orderBy(desc(reviewCycles.createdAt), asc(reviewCycles.id))
      .limit(limit)
      .offset(offset)
    return rows.map((row) =>
      toReviewCycleRecord(ReviewCycleEntity.create(JSON.parse(row.snapshotJson))),
    )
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
    command: ReviewCommand,
    statements: ReadonlyArray<D1PreparedStatement>,
    guards: ReadonlyArray<D1PreparedStatement> = [],
  ) {
    const db = this.c.env.DB
    const prior = await this.findByIdempotencyKey(accountId, command.idempotencyKey)
    if (prior !== null) {
      if (prior.commandDigest !== command.digest)
        throw new ReviewError(409, "idempotency_key_reused")
      await db.batch([...guards])
      return toReviewCycleRecord(ReviewCycleEntity.create(JSON.parse(prior.snapshotJson)))
    }
    try {
      await db.batch([
        ...guards,
        ...statements,
        toD1Statement(
          db,
          this.c.var.database.insert(reviewCycles).values({
            id: cycle.id,
            snapshotJson: JSON.stringify(toReviewCycleRecord(cycle)),
            createdByAccountId: accountId,
            idempotencyKey: command.idempotencyKey,
            commandDigest: command.digest,
            reason: command.reason,
            createdAt: cycle.createdAt,
          }),
        ),
      ])
    } catch {
      const replay = await this.findByIdempotencyKey(accountId, command.idempotencyKey)
      if (replay?.commandDigest === command.digest) {
        await db.batch([...guards])
        return toReviewCycleRecord(ReviewCycleEntity.create(JSON.parse(replay.snapshotJson)))
      }
      throw new ReviewError(409, "cycle_write_conflict")
    }
    return toReviewCycleRecord(cycle)
  }
}

function toReviewCycleRecord(value: ReviewCycleEntity) {
  return {
    id: value.id,
    name: value.name,
    starts_on: value.startsOn,
    ends_on: value.endsOn,
    evaluation_policy: value.evaluationPolicy,
    goals_procedure_key: value.goalsProcedureKey,
    evaluation_procedure_key: value.evaluationProcedureKey,
    created_by_account_id: value.createdByAccountId,
    created_at: value.createdAt,
  }
}
