import type { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"

const UTF8_ENCODER = new TextEncoder()

const columns = [
  "event_id",
  "request_id",
  "actor_account_id",
  "actor_employee_id",
  "action",
  "target_type",
  "target_id",
  "outcome",
  "reason_code",
  "authorization_json",
  "before_json",
  "after_json",
  "metadata_json",
  "client_ip",
  "client_name",
  "created_at",
] as const

const FORMULA_PREFIX = /^[ \t\r\n]*[=+\-@]/u

const NEEDS_RFC4180_QUOTES = /[",\r\n]/u

type Columns = Readonly<Record<(typeof columns)[number], string | number | null>>

type Props = Readonly<{ rows: ReadonlyArray<AuditEventDetailValue> }>

/** 監査の全文を書き出すRFC 4180のCSV。見出しと項目の順序、大きさの上限を固定する。 */
export class AuditCsvValue {
  static readonly header = `${columns.join(",")}\r\n`
  static readonly maxBytes = 16 * 1024 * 1024
  static readonly maxRecordBytes =
    AuditCsvValue.maxBytes - new TextEncoder().encode(AuditCsvValue.header).byteLength

  private readonly rows: Props["rows"]

  constructor(props: Props) {
    this.rows = props.rows
    Object.freeze(this)
  }

  /** 全文を組み立てずに一件ずつ数え、上限を超えた時点で止める。 */
  get exceedsLimit(): boolean {
    let recordBytes = 0

    for (const row of this.rows) {
      recordBytes += UTF8_ENCODER.encode(this.recordOf(row)).byteLength

      if (recordBytes > AuditCsvValue.maxRecordBytes) {
        return true
      }
    }

    return false
  }

  toString(): string {
    return [AuditCsvValue.header, ...this.rows.map((row) => this.recordOf(row))].join("")
  }

  private recordOf(row: AuditEventDetailValue): string {
    return AuditCsvValue.encodeRow({
      event_id: row.eventId,
      request_id: row.requestId,
      actor_account_id: row.actorAccountId,
      actor_employee_id: row.actorEmployeeId,
      action: row.action,
      target_type: row.targetType,
      target_id: row.targetId,
      outcome: row.outcome,
      reason_code: row.reasonCode,
      authorization_json: row.authorizationJson,
      before_json: row.beforeJson,
      after_json: row.afterJson,
      metadata_json: row.metadataJson,
      client_ip: row.clientIp,
      client_name: row.clientName,
      created_at: new Date(row.createdAt * 1_000).toISOString(),
    })
  }

  /** 既に見出しに対応した各列を持つ記録も、同じ順序と数式対策で出力する。 */
  static encodeRow(fields: Columns): string {
    return `${columns.map((column) => AuditCsvValue.encodeField(fields[column])).join(",")}\r\n`
  }

  private static encodeField(value: string | number | null): string {
    if (value === null || value === "") {
      return ""
    }

    const text = String(value)
    // 表計算ソフトが式として実行しないよう、先頭に引用符を足す。
    const guarded = FORMULA_PREFIX.test(text) ? `'${text}` : text

    return NEEDS_RFC4180_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
  }
}
