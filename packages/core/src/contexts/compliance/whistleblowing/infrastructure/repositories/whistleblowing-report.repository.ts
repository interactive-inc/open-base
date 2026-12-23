import { z } from "zod"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { WhistleblowingReportRevisionEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report-revision.entity"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { sql } from "drizzle-orm"
import {
  whistleblowingEntries as entries,
  whistleblowingReportRevisions as revisions,
  whistleblowingReports as reports,
  whistleblowingRequestKeys as keys,
} from "@open-base/core/database/schema/compliance/whistleblowing"
import type { WhistleblowingReportEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import { WhistleblowingEntryRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-entry.repository"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

const id = z.uuid().lowercase()
const text = (max: number) => z.string().trim().min(1).max(max)
/** 前後の空白を含めて受け取ったまま残す文字列。空白だけの値は受け付けない。 */
const asGiven = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((value) => value.trim().length > 0, "blank")
/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine(
      (values) => new Set(values.map((value) => JSON.stringify(value))).size === values.length,
      "duplicate",
    )

/** 保存する通報の中身。暗号化した項目を開いた後の形。 */
const submissionRecordSchema = z.strictObject({
  kind: z.enum([
    "public_interest",
    "power_harassment",
    "sexual_harassment",
    "maternity_harassment",
    "customer_harassment",
    "other",
  ]),
  identity: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("anonymous") }),
    z.strictObject({
      type: z.literal("named"),
      name: asGiven(200),
      contact: asGiven(500),
    }),
  ]),
  relationship: z
    .enum(["employee", "former_employee", "officer", "freelancer", "former_freelancer", "other"])
    .nullable(),
  subject: text(200),
  body: asGiven(10000),
  personnel_action_ids: distinct(id, 10),
  sensitive_information_consent: z.boolean(),
})

type SubmissionRecord = z.infer<typeof submissionRecordSchema>

/** 通報の暗号文を結び付ける行。通報は版を持たないので版は0。 */
const bindingOf = (id: string) => ({ table: "whistleblowing_reports", id, revision: 0 })

/**
 * 保存する通報の中身。種類（受け持つ種類での絞り込みと集計）と名乗りの区分（担当者の一覧）だけを平文で持ち、名前、
 * 連絡先、立場、件名、本文、発令の識別子、同意の有無は暗号化する。
 */
async function sealSubmission(contents: JsonSealer, id: string, submission: SubmissionRecord) {
  const secret = omitKeys(submission, ["kind"])
  const sealed = await contents.seal(secret, bindingOf(id))
  if (sealed instanceof Error) {
    return sealed
  }
  return JSON.stringify({ kind: submission.kind, identity_type: submission.identity.type, sealed })
}

/** 通報の今の状態。版の無い通報は受付。 */
type WhistleblowingStatus = "received" | WhistleblowingReportRevisionEntity["status"]

/** 同じ冪等キーで受け付けた要求。 */
type WhistleblowingReplay = Readonly<{
  reportId: string
  receivedOn: string
  digest: string
  target: "submission" | "message"
  sequence: number | null
  /** 受け付けの再送にだけ返す、冪等キーから作った鍵で暗号化した確認の番号。 */
  sealedCode: string | null
}>

/** 確認の番号で見つけた通報。通報者に返すのは状態と通知だけ。 */
type WhistleblowingReportHandle = Readonly<{
  id: string
  kind: WhistleblowingReportEntity["kind"]
  receivedOn: string
}>

/**
 * 通報者の側から通報を受け付け、確認の番号で通報を探す。保存する行にアカウント、主体、セッション、IPアドレス、
 * 要求の識別子、時刻を入れない。
 */
export class WhistleblowingReportRepository {
  constructor(private readonly c: Context) {}

  /** 保存した通報の中身を開く。平文の項目と暗号化した項目が食い違えば、書き換えられたとして失敗を返す。 */
  static async openSubmission(
    contents: JsonSealer,
    id: string,
    contentJson: string,
  ): Promise<SubmissionRecord | Error> {
    const stored = JSON.parse(contentJson) as {
      kind?: unknown
      identity_type?: unknown
      sealed?: unknown
    }

    const secret = await contents.open(stored.sealed, bindingOf(id))

    if (secret instanceof Error) {
      return secret
    }

    const parsed = submissionRecordSchema.safeParse({
      ...(typeof secret === "object" && secret !== null ? secret : {}),
      kind: stored.kind,
    })

    if (!parsed.success || parsed.data.identity.type !== stored.identity_type) {
      return new Error("whistleblowing_submission_invalid")
    }

    return parsed.data
  }

  /** 冪等キーのハッシュで受け付け済みの要求を探す。期限を過ぎた鍵は無いものとみなす。 */
  async findReplay(keySha256: string, today: string): Promise<WhistleblowingReplay | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT report_id, target, sequence, digest, sealed_code FROM ${keys}
        WHERE key_sha256 = ${keySha256} AND expires_on >= ${today}`,
    ).first<{
      report_id: string
      target: "submission" | "message"
      sequence: number | null
      digest: string
      sealed_code: string | null
    }>()

    if (!row) {
      return null
    }

    const report = await toD1Statement(
      this.c.env.DB,
      sql`SELECT received_on FROM ${reports} WHERE id = ${row.report_id}`,
    ).first<{ received_on: string }>()

    if (!report) {
      return null
    }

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
   * 同時の受け付けは一つだけが残り、もう一つは `idempotency_conflict` を返す。中身を暗号化できなければ書かずに
   * `whistleblowing_content_unavailable` を返す。
   */
  async submit(
    input: {
      id: string
      report: WhistleblowingReportEntity
      receivedOn: string
      codeSha256: string
      sealedCode: string
      keySha256: string
      digest: string
      expiresOn: string
    },
    sealer: JsonSealer,
  ) {
    const content = await sealSubmission(sealer, input.id, {
      kind: input.report.kind,
      identity: input.report.identity,
      relationship: input.report.relationship,
      subject: input.report.subject,
      body: input.report.body,
      personnel_action_ids: input.report.personnelActionIds,
      sensitive_information_consent: input.report.sensitiveInformationConsent,
    })

    if (content instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: content,
      })
    }

    try {
      await this.c.env.DB.batch([
        this.purgeExpiredKeys(input.receivedOn),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${reports} (id, received_on, follow_up_code_sha256, content_json)
            VALUES (${input.id}, ${input.receivedOn}, ${input.codeSha256}, ${content})`,
        ),
        toD1Statement(
          this.c.env.DB,
          sql`INSERT INTO ${keys} (key_sha256, report_id, target, sequence, digest, sealed_code,
            expires_on)
            VALUES (${input.keySha256}, ${input.id}, 'submission', NULL, ${input.digest},
            ${input.sealedCode}, ${input.expiresOn})`,
        ),
        new WhistleblowingAccessEventRepository(this.c).prepare({
          actor: "reporter",
          occurredOn: input.receivedOn,
          action: "submitted",
          reportId: input.id,
          records: [{ type: "report", id: input.id, revision: 0 }],
        }),
      ])

      return null
    } catch (error) {
      if (
        error instanceof Error &&
        /UNIQUE constraint failed: whistleblowing_request_keys/i.test(error.message)
      ) {
        return new ConflictError("idempotency_conflict", undefined, { cause: error })
      }

      throw error
    }
  }

  /** 期限を過ぎた冪等キーを消す文。 */
  purgeExpiredKeys(today: string) {
    return toD1Statement(this.c.env.DB, sql`DELETE FROM ${keys} WHERE expires_on < ${today}`)
  }

  /** 通報者が状態を確かめたことの監査を残す。 */
  async recordFollowUp(reportId: string, today: string) {
    await new WhistleblowingAccessEventRepository(this.c)
      .prepare({
        actor: "reporter",
        occurredOn: today,
        action: "followed_up",
        reportId,
        records: [{ type: "report", id: reportId, revision: 0 }],
      })
      .run()
  }

  /** 確認の番号のハッシュで通報を探す。 */
  async findByCode(codeSha256: string): Promise<WhistleblowingReportHandle | null> {
    const row = await toD1Statement(
      this.c.env.DB,
      sql`SELECT id, received_on, json_extract(content_json, '$.kind') AS kind FROM ${reports}
        WHERE follow_up_code_sha256 = ${codeSha256}`,
    ).first<{ id: string; received_on: string; kind: WhistleblowingReportEntity["kind"] }>()

    return row ? { id: row.id, kind: row.kind, receivedOn: row.received_on } : null
  }

  /**
   * 通報者に返す状態と、担当者が通報者に宛てた通知。訂正された通知は訂正した記録に置き換え、調査の経過と是正の措置、
   * 担当者の名前、記録した時刻は返さない。通報の中身と通知の本文を今の鍵で開けることを確かめ、開けなければ失敗を返す。
   * 通報の中身は返さない。
   */
  async reporterView(reportId: string, sealer: JsonSealer) {
    const batch2 = await this.c.env.DB.batch<Record<string, unknown>>([
      toD1Statement(this.c.env.DB, sql`SELECT content_json FROM ${reports} WHERE id = ${reportId}`),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(snapshot_json, '$.status') AS status FROM ${revisions}
          WHERE record_id = ${reportId} ORDER BY revision DESC LIMIT 1`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT notice.record_id AS record_id, notice.snapshot_json AS snapshot_json
          FROM ${entries} notice
          WHERE json_extract(notice.snapshot_json, '$.report_id') = ${reportId}
            AND json_extract(notice.snapshot_json, '$.kind') = 'reporter_notice'
            AND NOT EXISTS (
              SELECT 1 FROM ${entries} correction
              WHERE json_extract(correction.snapshot_json, '$.corrects_id') = notice.record_id
            )
          ORDER BY json_extract(notice.snapshot_json, '$.occurred_on'), notice.record_id`,
      ),
    ])

    const content = batch2[0]
    const status = batch2[1]
    const notices = batch2[2]
    const source = content?.results[0] as { content_json: string } | undefined

    if (!source) {
      return new UnavailableError("whistleblowing_content_unavailable")
    }

    const submission = await WhistleblowingReportRepository.openSubmission(
      sealer,
      reportId,
      source.content_json,
    )

    if (submission instanceof Error) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: submission,
      })
    }

    const opened = await Promise.all(
      ((notices?.results ?? []) as Array<{ record_id: string; snapshot_json: string }>).map((row) =>
        WhistleblowingEntryRepository.openEntry(sealer, row),
      ),
    )

    const failed = opened.find((notice) => notice instanceof Error)

    if (failed) {
      return new UnavailableError("whistleblowing_content_unavailable", undefined, {
        cause: failed,
      })
    }

    return {
      status: ((status?.results[0] as { status?: WhistleblowingStatus } | undefined)?.status ??
        "received") as WhistleblowingStatus,
      notices: opened.flatMap((notice) =>
        notice instanceof Error
          ? []
          : [{ id: notice.id, notified_on: notice.occurred_on, body: notice.body }],
      ),
    }
  }
}
