import {
  type Checkpoint,
  envelopeDigest,
  genesis,
  verifyCheckpoint,
} from "@/contexts/app/collection/domain/values/audit-checkpoint.value"
import type { SystemAuditEventProps } from "@/contexts/system/audit/domain/definitions/audit-event.definition"
import { prepareSystemAuditEventAppend } from "@/contexts/system/audit/interface/operations/prepare-system-audit-event-append"

export type ArchivePort = {
  read: (sequence: number) => Promise<Checkpoint | null>
  append: (sequence: number, previous: string, envelope: string) => Promise<Checkpoint>
}
type Stored = {
  sequence: number
  envelope: string
  digest: string | null
  signature: string | null
  queued_at: number
}
export class AuditArchiveAdapter {
  constructor(private readonly db: D1Database) {}
  prepare(event: SystemAuditEventProps) {
    return [
      ...prepareSystemAuditEventAppend({ database: this.db, event }),
      this.db
        .prepare("INSERT INTO collection_audit_queue(event_id,envelope,queued_at) VALUES(?,?,?)")
        .bind(event.eventId, JSON.stringify(event), event.occurredAtEpochMilliseconds),
    ]
  }
  guard(maxDelayMs: number) {
    return this.db
      .prepare(`SELECT CASE WHEN (SELECT failed FROM collection_audit_verification WHERE id=1)=0 AND NOT EXISTS(
 SELECT 1 FROM collection_audit_queue WHERE sequence=(SELECT coalesce(max(sequence),0)+1 FROM collection_audit_receipts)
 AND queued_at+?<=CAST((julianday('now')-2440587.5)*86400000 AS INTEGER))
 THEN 1 ELSE json_extract('{}','app_archive_delayed') END`)
      .bind(maxDelayMs)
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
      const anchor = await this.db
        .prepare("SELECT sequence,digest,signature FROM collection_audit_receipts WHERE sequence=?")
        .bind(start)
        .first<Checkpoint>()
      if (!anchor) throw new Error("Missing local checkpoint")
      await verifyCheckpoint(key, anchor)
      previous = anchor.digest
    }
    while (sequence < end) {
      const rows = await this.db
        .prepare(`SELECT q.sequence,q.envelope,r.digest,r.signature FROM collection_audit_queue q JOIN collection_audit_receipts r USING(sequence)
 WHERE q.sequence>? AND q.sequence<=? ORDER BY q.sequence LIMIT 100`)
        .bind(sequence, end)
        .all<Stored>()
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
    const last = await this.db
      .prepare(
        "SELECT sequence,digest,signature FROM collection_audit_receipts ORDER BY sequence DESC LIMIT 1",
      )
      .first<Checkpoint>()
    if (last) {
      await verifyCheckpoint(key, last)
      await this.compare(archive, key, last.sequence, last.digest)
    }
    const sequence = last?.sequence ?? 0,
      previous = last?.digest ?? genesis
    const next = await archive.read(sequence + 1)
    if (next) {
      await verifyCheckpoint(key, next)
      const pending = await this.db
        .prepare("SELECT envelope FROM collection_audit_queue WHERE sequence=?")
        .bind(sequence + 1)
        .first<string>("envelope")
      if (
        !pending ||
        next.sequence !== sequence + 1 ||
        next.digest !== (await envelopeDigest(sequence + 1, previous, pending))
      )
        throw new Error("Local audit tail missing")
    }
    return sequence
  }

  async verify(archive: ArchivePort, key: CryptoKey) {
    const end = await this.tail(archive, key)
    await this.verifyRange(archive, key, 0, end)
    return end
  }

  // 一巡開始時の末尾を固定し、書き込みが続いても先頭から再検査できるようにする。
  async verifyNext(archive: ArchivePort, key: CryptoKey, limit = 32) {
    if (!Number.isSafeInteger(limit) || limit < 1) throw new Error("Invalid verification limit")
    const state = await this.db
      .prepare("SELECT cursor,high_water,checked_at FROM collection_audit_verification WHERE id=1")
      .first<{ cursor: number; high_water: number; checked_at: number }>()
    if (!state) throw new Error("Missing audit verification state")
    try {
      const last = await this.tail(archive, key)
      if (last < state.high_water) throw new Error("Local audit tail missing")
      const restart = state.cursor === state.high_water
      const start = restart ? 0 : state.cursor
      const high = restart ? last : state.high_water
      const end = Math.min(high, start + limit)
      await this.verifyRange(archive, key, start, end)
      await this.db
        .prepare(
          "UPDATE collection_audit_verification SET cursor=?,high_water=?,checked_at=?,failed=0 WHERE id=1 AND checked_at=?",
        )
        .bind(end, high, Date.now(), state.checked_at)
        .run()
      return end
    } catch (error) {
      await this.db
        .prepare("UPDATE collection_audit_verification SET failed=1,checked_at=? WHERE id=1")
        .bind(Date.now())
        .run()
      throw error
    }
  }
  async deliver(archive: ArchivePort, key: CryptoKey, limit = 100) {
    const last = await this.db
      .prepare(
        "SELECT sequence,digest,signature FROM collection_audit_receipts ORDER BY sequence DESC LIMIT 1",
      )
      .first<Checkpoint>()
    if (last) await verifyCheckpoint(key, last)
    let sequence = last?.sequence ?? 0,
      previous = last?.digest ?? genesis
    const pending = await this.db
      .prepare(
        "SELECT sequence,envelope,queued_at FROM collection_audit_queue WHERE sequence>? ORDER BY sequence LIMIT ?",
      )
      .bind(sequence, limit)
      .all<Stored>()
    for (const row of pending.results) {
      if (row.sequence !== ++sequence) throw new Error("Audit sequence gap")
      const expected = await envelopeDigest(sequence, previous, row.envelope)
      const receipt = await archive.append(sequence, previous, row.envelope)
      await verifyCheckpoint(key, receipt)
      if (receipt.sequence !== sequence || receipt.digest !== expected)
        throw new Error("Archive receipt mismatch")
      await this.db
        .prepare(
          "INSERT INTO collection_audit_receipts(sequence,digest,signature,received_at) SELECT ?1,?2,?3,?4 WHERE NOT EXISTS(SELECT 1 FROM collection_audit_receipts WHERE sequence=?1 AND digest=?2 AND signature=?3)",
        )
        .bind(sequence, expected, receipt.signature, Date.now())
        .run()
      previous = expected
    }
    return pending.results.length
  }
}
