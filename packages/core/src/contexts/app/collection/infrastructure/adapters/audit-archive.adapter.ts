import {
  type Checkpoint,
  envelopeDigest,
  genesis,
  verifyCheckpoint,
} from "@open-base/core/app/collection/domain/values/audit-checkpoint.value"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/domain/definitions/audit-event.definition"
import { prepareSystemAuditEventAppend } from "@open-base/core/system/audit/interface/operations/prepare-system-audit-event-append"
import {
  collectionAuditQueue,
  collectionAuditReceipts,
  collectionAuditVerification,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { and, asc, desc, eq, gt, sql } from "drizzle-orm"
import { drizzle } from "drizzle-orm/d1"

export type ArchivePort = {
  read: (sequence: number) => Promise<Checkpoint | null>
  append: (sequence: number, previous: string, envelope: string) => Promise<Checkpoint>
}
type Stored = {
  sequence: number
  envelope: string
  digest: string | null
  signature: string | null
}
const checkpoint = {
  sequence: collectionAuditReceipts.sequence,
  digest: collectionAuditReceipts.digest,
  signature: collectionAuditReceipts.signature,
}
export class AuditArchiveAdapter {
  constructor(private readonly db: D1Database) {}
  prepare(event: SystemAuditEventProps) {
    return [
      ...prepareSystemAuditEventAppend({ database: this.db, event }),
      toD1Statement(
        this.db,
        sql`INSERT INTO ${collectionAuditQueue}(event_id,envelope,queued_at) VALUES(${event.eventId},${JSON.stringify(event)},${event.occurredAtEpochMilliseconds})`,
      ),
    ]
  }
  guard(maxDelayMs: number) {
    return toD1Statement(
      this.db,
      sql`SELECT CASE WHEN (SELECT failed FROM ${collectionAuditVerification} WHERE id=1)=0 AND NOT EXISTS(
 SELECT 1 FROM ${collectionAuditQueue} WHERE sequence=(SELECT coalesce(max(sequence),0)+1 FROM ${collectionAuditReceipts})
 AND queued_at+${maxDelayMs}<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
 THEN 1 ELSE json_extract('{}','app_archive_delayed') END`,
    )
  }
  private async compare(archive: ArchivePort, key: CryptoKey, sequence: number, digest: string) {
    const remote = await archive.read(sequence)
    if (!remote || remote.sequence !== sequence || remote.digest !== digest)
      throw new Error("Missing archive checkpoint")
    await verifyCheckpoint(key, remote)
  }

  private async verifyRange(archive: ArchivePort, key: CryptoKey, start: number, end: number) {
    let sequence = start,
      previous = genesis
    if (start) {
      const anchor = await drizzle(this.db)
        .select(checkpoint)
        .from(collectionAuditReceipts)
        .where(eq(collectionAuditReceipts.sequence, start))
        .get()
      if (!anchor) throw new Error("Missing local checkpoint")
      await verifyCheckpoint(key, anchor)
      previous = anchor.digest
    }
    while (sequence < end) {
      const rows = await toD1Statement(
        this.db,
        sql`SELECT q.sequence,q.envelope,r.digest,r.signature FROM ${collectionAuditQueue} q JOIN ${collectionAuditReceipts} r USING(sequence)
 WHERE q.sequence>${sequence} AND q.sequence<=${end} ORDER BY q.sequence LIMIT 100`,
      ).all<Stored>()
      if (!rows.results.length) throw new Error("Audit sequence gap")
      for (const row of rows.results) {
        if (
          row.sequence !== ++sequence ||
          !row.digest ||
          !row.signature ||
          row.digest !== (await envelopeDigest(sequence, previous, row.envelope))
        )
          throw new Error("Audit chain mismatch")
        await verifyCheckpoint(key, { sequence, digest: row.digest, signature: row.signature })
        previous = row.digest
        await this.compare(archive, key, sequence, previous)
      }
    }
  }
  private async tail(archive: ArchivePort, key: CryptoKey) {
    const last = await this.latest()
    if (last) {
      await verifyCheckpoint(key, last)
      await this.compare(archive, key, last.sequence, last.digest)
    }
    const sequence = last?.sequence ?? 0,
      previous = last?.digest ?? genesis
    const next = await archive.read(sequence + 1)
    if (next) {
      await verifyCheckpoint(key, next)
      const pending = await drizzle(this.db)
        .select({ envelope: collectionAuditQueue.envelope })
        .from(collectionAuditQueue)
        .where(eq(collectionAuditQueue.sequence, sequence + 1))
        .get()
        .then((row) => row?.envelope)
      if (
        !pending ||
        next.sequence !== sequence + 1 ||
        next.digest !== (await envelopeDigest(sequence + 1, previous, pending))
      )
        throw new Error("Local audit tail missing")
    }
    return sequence
  }

  private latest() {
    return drizzle(this.db)
      .select(checkpoint)
      .from(collectionAuditReceipts)
      .orderBy(desc(collectionAuditReceipts.sequence))
      .limit(1)
      .get()
  }

  async verify(archive: ArchivePort, key: CryptoKey) {
    const end = await this.tail(archive, key)
    await this.verifyRange(archive, key, 0, end)
    return end
  }

  // 一巡開始時の末尾を固定し、書き込みが続いても先頭から再検査できるようにする。
  async verifyNext(archive: ArchivePort, key: CryptoKey, limit = 32) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid verification limit")
    const state = await drizzle(this.db)
      .select({
        cursor: collectionAuditVerification.cursor,
        high_water: collectionAuditVerification.highWater,
        checked_at: collectionAuditVerification.checkedAt,
      })
      .from(collectionAuditVerification)
      .where(eq(collectionAuditVerification.id, 1))
      .get()
    if (!state) throw new Error("Missing audit verification state")
    try {
      const last = await this.tail(archive, key)
      if (last < state.high_water) throw new Error("Local audit tail missing")
      const restart = state.cursor === state.high_water
      const start = restart ? 0 : state.cursor
      const high = restart ? last : state.high_water
      const end = Math.min(high, start + limit)
      await this.verifyRange(archive, key, start, end)
      await drizzle(this.db)
        .update(collectionAuditVerification)
        .set({ cursor: end, highWater: high, checkedAt: Date.now(), failed: 0 })
        .where(
          and(
            eq(collectionAuditVerification.id, 1),
            eq(collectionAuditVerification.checkedAt, state.checked_at),
          ),
        )
        .run()
      return end
    } catch (error) {
      await drizzle(this.db)
        .update(collectionAuditVerification)
        .set({ failed: 1, checkedAt: Date.now() })
        .where(eq(collectionAuditVerification.id, 1))
        .run()
      throw error
    }
  }
  async deliver(archive: ArchivePort, key: CryptoKey, limit = 100) {
    const last = await this.latest()
    if (last) await verifyCheckpoint(key, last)
    let sequence = last?.sequence ?? 0,
      previous = last?.digest ?? genesis
    const pending = await drizzle(this.db)
      .select({ sequence: collectionAuditQueue.sequence, envelope: collectionAuditQueue.envelope })
      .from(collectionAuditQueue)
      .where(gt(collectionAuditQueue.sequence, sequence))
      .orderBy(asc(collectionAuditQueue.sequence))
      .limit(limit)
    for (const row of pending) {
      if (row.sequence !== ++sequence) throw new Error("Audit sequence gap")
      const expected = await envelopeDigest(sequence, previous, row.envelope)
      const receipt = await archive.append(sequence, previous, row.envelope)
      await verifyCheckpoint(key, receipt)
      if (receipt.sequence !== sequence || receipt.digest !== expected)
        throw new Error("Archive receipt mismatch")
      // 同じ受領の再送は無視し、別の受領は主キーの重複で失敗させる。
      await toD1Statement(
        this.db,
        sql`INSERT INTO ${collectionAuditReceipts}(sequence,digest,signature,received_at) SELECT ${sequence},${expected},${receipt.signature},${Date.now()} WHERE NOT EXISTS(SELECT 1 FROM ${collectionAuditReceipts} WHERE sequence=${sequence} AND digest=${expected} AND signature=${receipt.signature})`,
      ).run()
      previous = expected
    }
    return pending.length
  }
}
