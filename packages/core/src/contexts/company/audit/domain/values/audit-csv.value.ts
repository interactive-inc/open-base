import type { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"

const UTF8_ENCODER = new TextEncoder()

const HEADER = `${[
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
].join(",")}\r\n`

const FORMULA_PREFIX = /^[ \t\r\n]*[=+\-@]/u

const NEEDS_RFC4180_QUOTES = /[",\r\n]/u

type Props = Readonly<{ rows: ReadonlyArray<AuditEventDetailValue> }>

/** 監査の全文を書き出すRFC 4180のCSV。見出しと項目の順序、大きさの上限を固定する。 */
export class AuditCsvValue {
  static readonly maxBytes = 16 * 1024 * 1024

  /** 見出しを除いて、記録に使える大きさ。 */
  static readonly maxRecordBytes = AuditCsvValue.maxBytes - UTF8_ENCODER.encode(HEADER).byteLength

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
    return [HEADER, ...this.rows.map((row) => this.recordOf(row))].join("")
  }

  private recordOf(row: AuditEventDetailValue): string {
    const fields: ReadonlyArray<string | number | null> = [
      row.eventId,
      row.requestId,
      row.actorAccountId,
      row.actorEmployeeId,
      row.action,
      row.targetType,
      row.targetId,
      row.outcome,
      row.reasonCode,
      row.authorizationJson,
      row.beforeJson,
      row.afterJson,
      row.metadataJson,
      row.clientIp,
      row.clientName,
      new Date(row.createdAt * 1_000).toISOString(),
    ]

    return `${fields.map((field) => this.encodeField(field)).join(",")}\r\n`
  }

  private encodeField(value: string | number | null): string {
    const text = value === null ? "" : String(value)
    // 表計算ソフトが式として実行しないよう、先頭に引用符を足す。
    const guarded = FORMULA_PREFIX.test(text) ? `'${text}` : text

    return NEEDS_RFC4180_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded
  }
}
