import { sql } from "drizzle-orm"
import {
  whistleblowingEntries as entries,
  whistleblowingReportRevisions as revisions,
  whistleblowingReports as reports,
  whistleblowingRequestKeys as keys,
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import type { WhistleblowingReportEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import type {
  WhistleblowingKind,
  WhistleblowingStatus,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 通報者からの要求で使う保存の文脈。主体も要求の識別子も時刻も持たない。 */
export type WhistleblowingPublicContext = Readonly<{ db: D1Database }>

/** 同じ冪等キーで受け付けた要求。 */
export type WhistleblowingReplay = Readonly<{
  reportId: string
  receivedOn: string
  digest: string
  target: "submission" | "message"
  sequence: number | null
  /** 受け付けの再送にだけ返す、冪等キーから作った鍵で暗号化した確認の番号。 */
  sealedCode: string | null
}>

/** 確認の番号で見つけた通報。通報者に返すのは状態と通知だけ。 */
export type WhistleblowingReportHandle = Readonly<{
  id: string
  kind: WhistleblowingKind
  receivedOn: string
}>

/**
 * 通報者の側から通報を受け付け、確認の番号で通報を探す。保存する行にアカウント、主体、セッション、IPアドレス、
 * 要求の識別子、時刻を入れない。
 */
export class WhistleblowingReportRepository {
  constructor(private readonly c: WhistleblowingPublicContext) {}

  /** 冪等キーのハッシュで受け付け済みの要求を探す。期限を過ぎた鍵は無いものとみなす。 */
  async findReplay(keySha256: string, today: string): Promise<WhistleblowingReplay | null> {
    const row = await toD1Statement(
      this.c.db,
      sql`SELECT report_id, target, sequence, digest, sealed_code FROM ${keys}
        WHERE key_sha256 = ${keySha256} AND expires_on >= ${today}`,
    ).first<{
      report_id: string
      target: "submission" | "message"
      sequence: number | null
      digest: string
      sealed_code: string | null
    }>()
    if (!row) return null
    const report = await toD1Statement(
      this.c.db,
      sql`SELECT received_on FROM ${reports} WHERE id = ${row.report_id}`,
    ).first<{ received_on: string }>()
    if (!report) return null
    return {
      reportId: row.report_id,
      receivedOn: report.received_on,
      digest: row.digest,
      target: row.target,
      sequence: row.sequence,
      sealedCode: row.sealed_code,
    }
  }

  /**
   * 通報を受け付ける。期限を過ぎた冪等キーを消し、通報、冪等キー、監査の一行を一つのバッチで足す。同じ冪等キーの
   * 同時の受け付けは一つだけが残り、もう一つは `idempotency_conflict` を返す。
   */
  async submit(input: {
    id: string
    report: WhistleblowingReportEntity
    receivedOn: string
    codeSha256: string
    sealedCode: string
    keySha256: string
    digest: string
    expiresOn: string
    effects: readonly D1PreparedStatement[]
  }) {
    try {
      await this.c.db.batch([
        this.purgeExpiredKeys(input.receivedOn),
        toD1Statement(
          this.c.db,
          sql`INSERT INTO ${reports} (id, received_on, follow_up_code_sha256, content_json)
            VALUES (${input.id}, ${input.receivedOn}, ${input.codeSha256},
            ${JSON.stringify(input.report.submission)})`,
        ),
        toD1Statement(
          this.c.db,
          sql`INSERT INTO ${keys} (key_sha256, report_id, target, sequence, digest, sealed_code,
            expires_on)
            VALUES (${input.keySha256}, ${input.id}, 'submission', NULL, ${input.digest},
            ${input.sealedCode}, ${input.expiresOn})`,
        ),
        ...input.effects,
      ])
      return null
    } catch (error) {
      if (
        error instanceof Error &&
        /UNIQUE constraint failed: whistleblowing_request_keys/i.test(error.message)
      )
        return "idempotency_conflict" as const
      throw error
    }
  }

  /** 期限を過ぎた冪等キーを消す文。 */
  purgeExpiredKeys(today: string) {
    return toD1Statement(this.c.db, sql`DELETE FROM ${keys} WHERE expires_on < ${today}`)
  }

  /** 通報者が状態を確かめたことの監査を残す。 */
  async recordFollowUp(effects: readonly D1PreparedStatement[]) {
    await this.c.db.batch([...effects])
  }

  /** 確認の番号のハッシュで通報を探す。 */
  async findByCode(codeSha256: string): Promise<WhistleblowingReportHandle | null> {
    const row = await toD1Statement(
      this.c.db,
      sql`SELECT id, received_on, json_extract(content_json, '$.kind') AS kind FROM ${reports}
        WHERE follow_up_code_sha256 = ${codeSha256}`,
    ).first<{ id: string; received_on: string; kind: WhistleblowingKind }>()
    return row ? { id: row.id, kind: row.kind, receivedOn: row.received_on } : null
  }

  /**
   * 通報者に返す状態と、担当者が通報者に宛てた通知。訂正された通知は訂正した記録に置き換え、調査の経過と是正の措置、
   * 担当者の名前、記録した時刻は返さない。
   */
  async reporterView(reportId: string) {
    const [status, notices] = await this.c.db.batch<Record<string, unknown>>([
      toD1Statement(
        this.c.db,
        sql`SELECT json_extract(snapshot_json, '$.status') AS status FROM ${revisions}
          WHERE record_id = ${reportId} ORDER BY revision DESC LIMIT 1`,
      ),
      toD1Statement(
        this.c.db,
        sql`SELECT notice.record_id AS id, json_extract(notice.snapshot_json, '$.occurred_on') AS notified_on,
            json_extract(notice.snapshot_json, '$.body') AS body
          FROM ${entries} notice
          WHERE json_extract(notice.snapshot_json, '$.report_id') = ${reportId}
            AND json_extract(notice.snapshot_json, '$.kind') = 'reporter_notice'
            AND NOT EXISTS (
              SELECT 1 FROM ${entries} correction
              WHERE json_extract(correction.snapshot_json, '$.corrects_id') = notice.record_id
            )
          ORDER BY notified_on, notice.record_id`,
      ),
    ])
    return {
      status: ((status?.results[0] as { status?: WhistleblowingStatus } | undefined)?.status ??
        "received") as WhistleblowingStatus,
      notices: (notices?.results ?? []) as Array<{ id: string; notified_on: string; body: string }>,
    }
  }
}
