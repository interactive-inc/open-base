import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { ApplicationError, UnavailableError } from "@open-base/core/lib/errors"
import { SystemAttachmentLinks } from "@open-base/core/attachment/attachment/interface/operations/system-attachment-links"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { hasUniqueKeys, omitKeys } from "@open-base/core/lib/utils"
import { sql, type SQL } from "drizzle-orm"
import { z } from "zod"
import { healthRecordRevisions as records } from "@open-base/core/database/schema/safety/health"
import { HealthRecordEntity } from "@open-base/core/safety/health/domain/entities/health-record.entity"
import { HealthRecordTypeValue } from "@open-base/core/safety/health/domain/values/health-record-type.value"
import { HealthRecordValue } from "@open-base/core/safety/health/domain/values/health-record.value"
import { HealthAccessEventRepository } from "@open-base/core/safety/health/infrastructure/repositories/health-access-event.repository"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"

const id = z.uuid().lowercase()

const revision = z.number().int().min(0).max(2147483646)

const date = z.iso.date()

const text = (max: number) => z.string().trim().min(1).max(max)

/** 重なりの無い一覧。 */
const distinct = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .max(max)
    .refine((values) => hasUniqueKeys(values, (value) => JSON.stringify(value)), "duplicate")

const document = z.strictObject({
  attachment_id: id,
  sha256: z.string().regex(/^[0-9a-f]{64}$/u, "sha256"),
})

const opinion = z.strictObject({
  heard_on: date,
  given_by: z.enum(["occupational_physician", "physician", "dentist"]),
  category: z.enum(["normal", "restricted", "leave"]),
  document: document.nullable(),
})

const measure = z.strictObject({
  decided_on: date,
  measures: distinct(
    z.enum(["workplace_change", "task_change", "hours_reduction", "night_work_reduction", "other"]),
    5,
  ),
  reported_to_committee: z.boolean(),
})

const workingTime = z
  .strictObject({
    period_from: date,
    period_to: date,
    record_ids: distinct(id, 62).min(1),
    record_revisions: z.array(z.number().int().positive()).min(1).max(62).optional(),
  })
  .refine((value) => value.period_from <= value.period_to, {
    message: "period reversed",
    path: ["period_to"],
  })

const recordBase = {
  id,
  expected_revision: revision,
  recorded_on: date,
  status: z.enum(["recorded", "voided"]),
  reason: text(1000).nullable(),
}

const checkup = z.strictObject({
  type: z.literal("checkup"),
  ...recordBase,
  employee_id: z.string().regex(/^\S{1,128}$/),
  kind: z.enum([
    "hiring",
    "periodic",
    "specific_work",
    "special",
    "dental",
    "instructed",
    "submitted",
    "self_initiated",
  ]),
  examined_on: date,
  submitted_on: date.nullable(),
  result_notified_on: date.optional(),
  result: document,
  abnormal_finding: z.boolean(),
  opinion: opinion.nullable(),
  measure: measure.nullable(),
})

const interview = z.strictObject({
  type: z.literal("interview"),
  ...recordBase,
  employee_id: z.string().regex(/^\S{1,128}$/),
  basis: z.enum(["long_hours", "research_development", "high_professional", "stress"]),
  requested_on: date.nullable(),
  working_time_notified_on: date.optional(),
  conducted_on: date,
  working_time: workingTime.nullable(),
  result: document,
  opinion: opinion.nullable(),
  measure: measure.nullable(),
})

const stressCheckRound = z
  .strictObject({
    type: z.literal("stress_check_round"),
    ...recordBase,
    conducted_from: date,
    conducted_to: date,
    implementer: z.enum(["physician", "public_health_nurse", "trained_professional"]),
    group_analysis: document.nullable(),
    authority_report: z
      .strictObject({
        submitted_on: date,
        reference: text(200),
      })
      .nullable(),
  })
  .refine((value) => value.conducted_from <= value.conducted_to, {
    message: "period reversed",
    path: ["conducted_to"],
  })

const stressCheckResult = z.strictObject({
  type: z.literal("stress_check_result"),
  ...recordBase,
  round_id: id,
  employee_id: z.string().regex(/^\S{1,128}$/),
  consent: z.strictObject({
    obtained_on: date,
    method: z.enum(["written", "electronic"]),
    evidence: document,
  }),
  received_on: date,
  stress_timeline: z
    .strictObject({
      conducted_at: z.iso.datetime({ offset: true, precision: 3 }),
      result_notified_at: z.iso.datetime({ offset: true, precision: 3 }),
      obtained_at: z.iso.datetime({ offset: true, precision: 3 }),
      received_at: z.iso.datetime({ offset: true, precision: 3 }),
    })
    .optional(),
  result: document,
})

/** 暗号化した項目を開いた一つの版の形。開いた中身が形に合わなければ、開けないときと同じ失敗にする。 */
const rowSchema = z.union([checkup, interview, stressCheckRound, stressCheckResult])

type HealthRecordRow = z.infer<typeof rowSchema>

/** 担当者が受け持つ範囲と、暗号化した項目を開く部品。主体と資格を確かめる文は `c.var.revisions` が持つ。 */
type HealthRecordAccess = Readonly<{
  scopes: ReadonlySet<HealthRecordEntity["scope"]>
  contents: JsonSealer
}>

/**
 * 一覧の絞り込み。種類と従業員だけで、結果、意見、措置の中身では絞らない。種類は必ず決め、閲覧の記録をその種類の範囲に
 * 残す。
 */
type HealthRecordQuery = Readonly<{
  type: HealthRecordRow["type"]
  employeeId?: string
  offset: number
  limit: number
}>

type Row = Readonly<{
  record_id: string
  revision: number
  actor_account_id: string
  recorded_at: string
  snapshot_json: string
}>

/**
 * 暗号化する項目。理由、医師が異常の所見があると診断したか、医師の意見、就業上の措置。ほかの項目は一覧、版の固定、
 * 同意と実施の記録の確かめ、保存の期間のために平文で持つ。
 */
const SEALED = [
  "reason",
  "abnormal_finding",
  "opinion",
  "measure",
  "result_notified_on",
  "working_time_notified_on",
  "stress_timeline",
]

/** 一覧に使う、平文で持つ項目。暗号化した項目を開かずに読む。 */
type PlainRecord = Readonly<{
  type: HealthRecordRow["type"]
  employee_id?: string
  status: "recorded" | "voided"
  recorded_on: string
  kind?: string
  examined_on?: string
  basis?: string
  conducted_on?: string
  conducted_from?: string
  conducted_to?: string
  round_id?: string
  received_on?: string
}>

/**
 * 担当者が読み書きする健康の記録の版。受け持つ範囲の種類だけを扱い、受け持たない種類は無い記録と同じく扱う。読んだ
 * 識別子と版は、返す前に閲覧の記録に残し、残せなければ返さない。
 */
export class HealthRecordRepository {
  constructor(private readonly c: Context) {}

  private get accessEvents() {
    return new HealthAccessEventRepository(this.c)
  }

  /** 受け持つ範囲の種類の名前の一覧を、問い合わせに束縛する一つのJSONの値にする。 */
  private types(access: HealthRecordAccess) {
    const types = ["checkup", "interview", "stress_check_round", "stress_check_result"] as const

    return JSON.stringify(
      types.filter((type) => access.scopes.has(new HealthRecordTypeValue({ value: type }).scope)),
    )
  }

  private latest(where: SQL, access: HealthRecordAccess) {
    return sql`SELECT current.record_id AS record_id, current.revision AS revision,
        current.actor_account_id AS actor_account_id, current.recorded_at AS recorded_at,
        current.snapshot_json AS snapshot_json
      FROM ${records} current
      WHERE current.revision = (SELECT max(latest.revision) FROM ${records} latest
          WHERE latest.record_id = current.record_id)
        AND json_extract(current.snapshot_json, '$.type') IN (SELECT value FROM json_each(${this.types(access)}))
        AND ${where}`
  }

  /**
   * 受け持つ範囲の記録の最新の版を一覧する。種類、従業員、状態、記録した日と、誰の何の記録かを決める日だけを返し、
   * 原本、意見、措置は返さない。暗号化した項目を開かない。
   */
  async list(query: HealthRecordQuery, access: HealthRecordAccess) {
    const filters: SQL[] = [sql`json_extract(current.snapshot_json, '$.type') = ${query.type}`]

    if (query.employeeId !== undefined) {
      filters.push(sql`json_extract(current.snapshot_json, '$.employee_id') = ${query.employeeId}`)
    }

    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          sql`${this.latest(sql.join(filters, sql` AND `), access)}
          ORDER BY current.recorded_at DESC, current.record_id LIMIT ${query.limit} OFFSET ${query.offset}`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    if (!result) {
      throw new Error("health_records_unavailable")
    }

    const rows = result.results.map((row) => ({
      row,
      record: JSON.parse(row.snapshot_json) as PlainRecord,
    }))

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      this.accessEvents.prepareAccess({
        action: "listed",
        scope: new HealthRecordTypeValue({ value: query.type }).scope,
        subjectEmployeeId: query.employeeId ?? null,
        records: rows.map((item) => ({
          type: item.record.type,
          id: item.row.record_id,
          revision: item.row.revision,
        })),
      }),
    ])

    return rows.map((item) => ({
      id: item.row.record_id,
      revision: item.row.revision,
      type: item.record.type,
      employee_id:
        item.record.type === "stress_check_round" ? null : (item.record.employee_id ?? null),
      status: item.record.status,
      recorded_on: item.record.recorded_on,
      ...(item.record.type === "checkup"
        ? { kind: item.record.kind, examined_on: item.record.examined_on }
        : item.record.type === "interview"
          ? { basis: item.record.basis, conducted_on: item.record.conducted_on }
          : item.record.type === "stress_check_round"
            ? { conducted_from: item.record.conducted_from, conducted_to: item.record.conducted_to }
            : { round_id: item.record.round_id, received_on: item.record.received_on }),
    }))
  }

  /**
   * 受け持つ範囲の記録のすべての版を、記録した人と時刻とともに新しい順に返す。受け持たない種類と無い記録は同じく null。
   * 暗号化した項目を開けない版があれば、閲覧の記録に残さず失敗を返す。
   */
  async read(id: string, access: HealthRecordAccess) {
    const batch2 = await this.c.env.DB.batch<Row>([
      toD1Statement(this.c.env.DB, this.latest(sql`current.record_id = ${id}`, access)),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const latest = batch2[0]
    const history = batch2[1]
    const head = latest?.results[0]

    if (!head) {
      return null
    }

    const opening = await this.open(access.contents, head)

    if (opening instanceof Error) {
      return opening
    }

    const current = HealthRecordEntity.from(new HealthRecordValue(opening))

    const opened = await Promise.all(
      (history?.results ?? []).map(async (row) => ({
        row,
        record: await this.open(access.contents, row),
      })),
    )

    const failed = opened.find((item) => item.record instanceof Error)

    if (failed) {
      return this.contentUnavailable(failed.record)
    }

    const versions = opened.flatMap((item) => {
      if (item.record instanceof Error) {
        return []
      }

      const snapshot = omitKeys(item.record, ["expected_revision"])

      return [
        {
          ...snapshot,
          revision: item.row.revision,
          actor_account_id: item.row.actor_account_id,
          recorded_at: item.row.recorded_at,
        },
      ]
    })

    await this.c.env.DB.batch([
      ...this.c.var.revisions.access.guards,
      this.accessEvents.prepareAccess({
        action: "read",
        scope: current.scope,
        subjectEmployeeId: current.subjectEmployeeId,
        records: [{ type: current.details.type, id, revision: head.revision }],
      }),
    ])

    return {
      id,
      revision: head.revision,
      versions,
      /** 医師の意見を聴く日の目安。健康診断だけが持ち、遅れを判定しない。 */
      opinion_due_on: current.opinionDueOn,
      /** 記録を保存する最後の日。期間の定めが無ければ null。 */
      retain_until: current.retainUntil,
    }
  }

  /**
   * 書き込みの前に、受け持つ範囲の記録の最新の版を読む。受け持たない種類と無い記録は null。暗号化した項目を開けなければ
   * 失敗を返す。
   */
  async readState(
    id: string,
    access: HealthRecordAccess,
  ): Promise<HealthRecordEntity | UnavailableError | null> {
    const result = (
      await this.c.env.DB.batch<Row>([
        toD1Statement(
          this.c.env.DB,
          sql`SELECT record_id, revision, actor_account_id, recorded_at, snapshot_json FROM ${records}
          WHERE record_id = ${id} ORDER BY revision DESC LIMIT 1`,
        ),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    const row = result?.results[0]

    if (!row) {
      return null
    }

    const plain = JSON.parse(row.snapshot_json) as PlainRecord

    if (!access.scopes.has(new HealthRecordTypeValue({ value: plain.type }).scope)) {
      return null
    }

    return this.restore(access.contents, row)
  }

  /** 取り消していない実施の記録があるか。 */
  async hasOpenRound(id: string, day?: string) {
    const result = (
      await this.c.env.DB.batch<{ id: string }>([
        toD1Statement(this.c.env.DB, this.openRound(id, day)),
        ...this.c.var.revisions.access.guards,
      ])
    )[0]

    return (result?.results.length ?? 0) > 0
  }

  private openRound(id: string, day?: string) {
    return sql`SELECT current.record_id AS id FROM ${records} current
      WHERE current.record_id = ${id}
        AND json_extract(current.snapshot_json, '$.type') = 'stress_check_round'
        AND ${day ?? null} BETWEEN json_extract(current.snapshot_json,'$.conducted_from') AND json_extract(current.snapshot_json,'$.conducted_to')
        AND json_extract(current.snapshot_json, '$.status') = 'recorded'
        AND current.revision = (SELECT max(latest.revision) FROM ${records} latest
          WHERE latest.record_id = current.record_id)`
  }

  /** 同じ冪等キーで記録した版。暗号化した項目を開けなければ失敗を返す。 */
  async load(id: string, key: string, contents: JsonSealer) {
    const replay = (
      await this.c.var.revisions.load(records, {
        id,
        key,
        compare: "latest",
      })
    ).replay

    return replay ? this.restore(contents, replay) : null
  }

  /**
   * 版を足し、同じバッチで閲覧の記録に識別子と版を残す。Systemの監査には残さない。
   * 理由、異常の所見の有無、意見、措置を暗号化できなければ書かずに `health_record_content_unavailable` を返す。
   * 前の版に無い原本は、記録する担当者の添付として確かめて同じバッチで紐付ける。意見の原本は封筒の中にあるので、
   * 前の版を開いて比べる。
   */
  async save(
    record: HealthRecordEntity,
    key: string,
    contents: JsonSealer,
    workingTimeGuard?: D1PreparedStatement,
  ) {
    const stored = await this.c.var.revisions.snapshot(
      records,
      { id: record.id, revision: record.baseRevision },
      (snapshot) => ({ revision: record.baseRevision, snapshot_json: JSON.stringify(snapshot) }),
    )

    const previous = stored && (await this.restore(contents, stored))

    if (previous instanceof ApplicationError) {
      return previous
    }

    const references = await new SystemAttachmentLinks(this.c).prepare({
      attachments: record.documents,
      kept: previous?.documents,
    })

    if (references instanceof ApplicationError) {
      return references
    }

    // 項目の順序は形の宣言の順に揃える。再送の比べ合わせは、開いた版と文字列で比べる。
    const snapshot = rowSchema.parse({
      id: record.id,
      expected_revision: record.baseRevision,
      recorded_on: record.recordedOn,
      status: record.status,
      reason: record.reason,
      ...record.details,
    })

    const plain = Object.keys(snapshot).filter((name) => !SEALED.includes(name))

    const sealed = await contents.sealRecord(
      snapshot,
      plain,
      this.bindingOf(record.id, record.revision),
    )

    if (sealed instanceof Error) {
      return this.contentUnavailable(sealed)
    }

    const expected = JSON.stringify(snapshot)

    return this.c.var.revisions
      .forActor({
        ...this.c.var.revisions.access,
        disclose: async () => {},
        audit: () => [
          this.accessEvents.prepareAccess({
            action: "recorded",
            scope: record.scope,
            subjectEmployeeId: record.subjectEmployeeId,
            records: [{ type: record.details.type, id: record.id, revision: record.revision }],
          }),
        ],
      })
      .save(
        { table: records, target: "health_record" },
        {
          command: sealed as { id: string; expected_revision: number },
          key,
          references: [
            ...references,
            ...(workingTimeGuard ? [workingTimeGuard] : []),
            ...(record.details.type === "stress_check_result" && record.status === "recorded"
              ? [
                  batchGuard(
                    this.c.env.DB,
                    sql`EXISTS (${this.openRound(record.details.round_id, record.details.stress_timeline?.conducted_at.slice(0, 10))})`,
                  ),
                ]
              : []),
          ],
          same: async (prior) => {
            const opened = await this.open(contents, prior)

            return !(opened instanceof Error) && JSON.stringify(opened) === expected
          },
        },
      )
  }

  /** 消去を申請する記録の全ての版から原本と、最後に追記した時刻だけを抽出する。 */
  async documentsForErasure(ids: readonly string[], contents: JsonSealer) {
    const rows = await this.c.env.DB.batch<{
      snapshot_json: string
      revision: number
      recorded_at: string
    }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT revision,snapshot_json,recorded_at FROM ${records}
       WHERE record_id IN (SELECT value FROM json_each(${JSON.stringify(ids)})) ORDER BY recorded_at`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const documents = new Map<string, string>()

    for (const row of rows[0]?.results ?? []) {
      const restored = await this.restore(contents, row)

      if (restored instanceof ApplicationError) {
        return restored
      }

      for (const document of restored.documents) {
        if (document) {
          documents.set(document.attachment_id, document.sha256)
        }
      }
    }

    return {
      documents: Array.from(documents, (entry) => ({
        attachment_id: entry[0],
        sha256: entry[1],
      })).sort((a, b) => a.attachment_id.localeCompare(b.attachment_id)),
      submittedAt: rows[0]?.results.at(-1)?.recorded_at,
    }
  }

  /** 保存した版を開いて読み戻す。開けなければ失敗を返す。 */
  private async restore(
    contents: JsonSealer,
    row: Readonly<{ revision: number; snapshot_json: string }>,
  ) {
    const opened = await this.open(contents, row)

    return opened instanceof Error ? opened : HealthRecordEntity.from(new HealthRecordValue(opened))
  }

  /** 保存した版の暗号化した項目を開く。開けなければ失敗を返し、平文を返さない。 */
  private async open(
    contents: JsonSealer,
    row: Readonly<{ revision: number; snapshot_json: string }>,
  ): Promise<HealthRecordRow | UnavailableError> {
    const stored = JSON.parse(row.snapshot_json) as { id?: unknown }

    if (typeof stored.id !== "string") {
      return this.contentUnavailable()
    }

    const opened = await contents.openRecord(stored, this.bindingOf(stored.id, row.revision))

    if (opened instanceof Error) {
      return this.contentUnavailable(opened)
    }

    const parsed = rowSchema.safeParse(opened)

    return parsed.success ? parsed.data : this.contentUnavailable(parsed.error)
  }

  /** 記録の版の暗号文を結び付ける行。 */
  private bindingOf(id: string, revision: number) {
    return { table: "health_record_revisions", id, revision }
  }

  /** 暗号化した項目を開けないときの失敗。鍵が無いか違うか、暗号文が変えられている。 */
  private contentUnavailable(cause?: unknown) {
    return new UnavailableError("health_record_content_unavailable", undefined, { cause })
  }
}
