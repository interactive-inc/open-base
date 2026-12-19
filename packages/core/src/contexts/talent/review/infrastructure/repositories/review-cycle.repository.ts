import { and, asc, desc, eq } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"
import { reviewCycles } from "@open-base/core/database/schema/talent/review/review"
import type {
  ReviewContext,
  ReviewCommand,
} from "@open-base/core/talent/review/configuration/review-context"
import { ReviewCycleEntity } from "@open-base/core/talent/review/domain/entities/review-cycle.entity"
import { ReviewError } from "@open-base/core/talent/review/domain/errors"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export class ReviewCycleRepository {
  constructor(private readonly c: ReviewContext) {}
  async find(id: string) {
    const [row] = await drizzle(this.c.env.DB)
      .select({ snapshotJson: reviewCycles.snapshotJson })
      .from(reviewCycles)
      .where(eq(reviewCycles.id, id))
      .limit(1)
    return row === undefined ? null : ReviewCycleEntity.create(JSON.parse(row.snapshotJson))
  }
  async list(limit = 50, offset = 0) {
    const rows = await drizzle(this.c.env.DB)
      .select({ snapshotJson: reviewCycles.snapshotJson })
      .from(reviewCycles)
      .orderBy(desc(reviewCycles.createdAt), asc(reviewCycles.id))
      .limit(limit)
      .offset(offset)
    return rows.map((row) => ReviewCycleEntity.create(JSON.parse(row.snapshotJson)).data)
  }
  private async findByIdempotencyKey(key: string) {
    const [row] = await drizzle(this.c.env.DB)
      .select({
        commandDigest: reviewCycles.commandDigest,
        snapshotJson: reviewCycles.snapshotJson,
      })
      .from(reviewCycles)
      .where(
        and(
          eq(reviewCycles.createdByAccountId, this.c.actor.accountId),
          eq(reviewCycles.idempotencyKey, key),
        ),
      )
      .limit(1)
    return row ?? null
  }
  async save(
    cycle: ReviewCycleEntity,
    command: ReviewCommand,
    statements: ReadonlyArray<D1PreparedStatement>,
    guards: ReadonlyArray<D1PreparedStatement> = [],
  ) {
    const db = this.c.env.DB
    const prior = await this.findByIdempotencyKey(command.idempotencyKey)
    if (prior !== null) {
      if (prior.commandDigest !== command.digest)
        throw new ReviewError(409, "idempotency_key_reused")
      await db.batch([...guards])
      return ReviewCycleEntity.create(JSON.parse(prior.snapshotJson)).data
    }
    try {
      await db.batch([
        ...guards,
        ...statements,
        toD1Statement(
          db,
          drizzle(db)
            .insert(reviewCycles)
            .values({
              id: cycle.data.id,
              snapshotJson: JSON.stringify(cycle.data),
              createdByAccountId: this.c.actor.accountId,
              idempotencyKey: command.idempotencyKey,
              commandDigest: command.digest,
              reason: command.reason,
              createdAt: cycle.data.created_at,
            }),
        ),
      ])
    } catch {
      const replay = await this.findByIdempotencyKey(command.idempotencyKey)
      if (replay?.commandDigest === command.digest) {
        await db.batch([...guards])
        return ReviewCycleEntity.create(JSON.parse(replay.snapshotJson)).data
      }
      throw new ReviewError(409, "cycle_write_conflict")
    }
    return cycle.data
  }
}
