import { sql } from "drizzle-orm"
import { AUDIT_CSV_MAX_BYTES } from "@open-base/core/company/audit/lib/audit-csv"

/**
 * 監査イベントの読取り元。公開する識別子は event_id であり、主キーの id は UUID である。
 * 一覧の keyset と snapshot には追記順を表す整数が要るため、追記専用で削除も更新もしない
 * company_audit_events の rowid を内部の id として使う。rowid は外へ出さない。
 */
export const AUDIT_EVENT_RELATION = `SELECT event.rowid AS id, event.event_id, event.request_id,
  event.actor_account_id, employee_context.employee_id AS actor_employee_id, event.action,
  event.target_type, event.target_id, event.outcome, event.reason_code, event.authorization_json,
  event.before_json, event.after_json, event.metadata_json, event.client_ip, event.client_name,
  event.created_at
FROM company_audit_events event
LEFT JOIN company_audit_event_employee_contexts employee_context
  ON employee_context.audit_event_id = event.id`
const AUDIT_EVENT_SOURCE = `(${AUDIT_EVENT_RELATION}) company_audit_event_details`
// 監査の SQL 断片は、この file の固定の文字列だけから組んで埋め込む。値を含まない。
export const AUDIT_EVENT_SOURCE_SQL = sql.raw(AUDIT_EVENT_SOURCE)

export const SEARCH_MAX_LIMIT = 100
export const SEARCH_SUMMARY_WIRE_BUDGET_BYTES = 4 * 1024 * 1024
export const EXPORT_MAX_ROWS = 50_000
export const EXPORT_CHUNK_SIZE = 5_000
export const EXPORT_DETAIL_WIRE_CHUNK_BYTES = 4 * 1024 * 1024
export const D1_MAX_HEX_SOURCE_BYTES = 999_000
export const D1_MAX_RESULT_VALUE_BYTES = 2_000_000
export const D1_SEGMENT_QUERY_SOURCE_BYTES = D1_MAX_HEX_SOURCE_BYTES * 2
export const EXPORT_MAX_SEGMENT_QUERIES = Math.ceil(
  AUDIT_CSV_MAX_BYTES / D1_SEGMENT_QUERY_SOURCE_BYTES,
)

export const SUMMARY_TEXT_COLUMNS = [
  "event_id",
  "request_id",
  "action",
  "target_type",
  "target_id",
  "outcome",
  "reason_code",
  "client_name",
] as const

function byteProjectionFixedBytes(columns: ReadonlyArray<string>): number {
  const properties = [
    "id",
    "actor_account_id",
    "actor_employee_id",
    "created_at",
    ...columns.flatMap((column) => [`${column}_type`, `${column}_value`]),
  ]
  const objectBytes =
    2 +
    Math.max(0, properties.length - 1) +
    properties.reduce((total, property) => total + property.length + 3, 0)
  // typeof values serialize as six-byte JSON strings; nullable byte values need up to four bytes.
  const textValueBytes = columns.length * (6 + 4)
  // Array framing and a transport margin keep the SQL estimate conservative.
  return objectBytes + textValueBytes + 64
}

const SUMMARY_ROW_WIRE_FIXED_BYTES = byteProjectionFixedBytes(SUMMARY_TEXT_COLUMNS)

export const SUMMARY_TEXT_RAW_BYTES_SQL = SUMMARY_TEXT_COLUMNS.map(
  (column) => `CASE WHEN ${column} IS NULL THEN 0 ELSE length(CAST(${column} AS BLOB)) END`,
).join(" +\n  ")

export const SUMMARY_MAX_TEXT_BYTES_SQL = `max(${SUMMARY_TEXT_COLUMNS.map(
  (column) => `CASE WHEN ${column} IS NULL THEN 0 ELSE length(CAST(${column} AS BLOB)) END`,
).join(", ")})`

export const SUMMARY_STORAGE_OK_SQL = `
  typeof(id) = 'integer' AND
  ${SUMMARY_TEXT_COLUMNS.map(
    (column) => `(typeof(${column}) = 'text' OR typeof(${column}) = 'null')`,
  ).join(" AND\n  ")} AND
  (typeof(actor_account_id) = 'text' OR typeof(actor_account_id) = 'null') AND
  (typeof(actor_employee_id) = 'text' OR typeof(actor_employee_id) = 'null') AND
  typeof(created_at) = 'integer'
`

/**
 * Exact summary reads return uppercase hex strings, so twice the stored text bytes plus a
 * conservative fixed envelope is a byte-faithful upper bound without invoking json_quote.
 */
export const SUMMARY_WIRE_BYTES_SQL = `
  ${SUMMARY_ROW_WIRE_FIXED_BYTES} + 2 * (${SUMMARY_TEXT_RAW_BYTES_SQL}) +
  length(CAST(id AS BLOB)) +
  CASE WHEN actor_account_id IS NULL THEN 4
       ELSE length(CAST(actor_account_id AS BLOB)) END +
  CASE WHEN actor_employee_id IS NULL THEN 4
       ELSE length(CAST(actor_employee_id AS BLOB)) END +
  length(CAST(created_at AS BLOB))
`

export const DETAIL_TEXT_COLUMNS = [
  "event_id",
  "request_id",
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
] as const

const DETAIL_ROW_WIRE_FIXED_BYTES = byteProjectionFixedBytes(DETAIL_TEXT_COLUMNS)

export type DetailTextColumn = (typeof DETAIL_TEXT_COLUMNS)[number]
export type SummaryTextColumn = (typeof SUMMARY_TEXT_COLUMNS)[number]

export const SUMMARY_DESCRIPTOR_LAYOUT_COLUMNS = [
  "actor_account_id",
  "actor_employee_id",
  ...SUMMARY_TEXT_COLUMNS.map(
    (column) =>
      `CASE WHEN ${column} IS NULL THEN NULL ` +
      `ELSE length(CAST(${column} AS BLOB)) END AS ${column}_bytes`,
  ),
  ...SUMMARY_TEXT_COLUMNS.map((column) => `typeof(${column}) AS ${column}_type`),
].join(", ")

export const DETAIL_DESCRIPTOR_LAYOUT_COLUMNS = [
  "actor_account_id",
  "actor_employee_id",
  ...DETAIL_TEXT_COLUMNS.map(
    (column) =>
      `CASE WHEN ${column} IS NULL THEN NULL ` +
      `ELSE length(CAST(${column} AS BLOB)) END AS ${column}_bytes`,
  ),
  ...DETAIL_TEXT_COLUMNS.map((column) => `typeof(${column}) AS ${column}_type`),
].join(", ")

const DETAIL_TEXT_RAW_BYTES_SQL = DETAIL_TEXT_COLUMNS.map(
  (column) => `CASE WHEN ${column} IS NULL THEN 0 ELSE length(CAST(${column} AS BLOB)) END`,
).join(" +\n  ")

export const DETAIL_MAX_TEXT_BYTES_SQL = `max(${DETAIL_TEXT_COLUMNS.map(
  (column) => `CASE WHEN ${column} IS NULL THEN 0 ELSE length(CAST(${column} AS BLOB)) END`,
).join(", ")})`

export const DETAIL_STORAGE_OK_SQL = `
  typeof(id) = 'integer' AND
  ${DETAIL_TEXT_COLUMNS.map(
    (column) => `(typeof(${column}) = 'text' OR typeof(${column}) = 'null')`,
  ).join(" AND\n  ")} AND
  (typeof(actor_account_id) = 'text' OR typeof(actor_account_id) = 'null') AND
  (typeof(actor_employee_id) = 'text' OR typeof(actor_employee_id) = 'null') AND
  typeof(created_at) = 'integer'
`

export const DETAIL_RAW_BYTES_SQL = `
  (${DETAIL_TEXT_RAW_BYTES_SQL}) +
  CASE WHEN actor_account_id IS NULL THEN 0
       ELSE length(CAST(actor_account_id AS BLOB)) END +
  CASE WHEN actor_employee_id IS NULL THEN 0
       ELSE length(CAST(actor_employee_id AS BLOB)) END +
  length(CAST(created_at AS BLOB))
`

/** Normal detail reads return hex, whose payload is exactly two ASCII bytes per stored text byte. */
export const DETAIL_WIRE_BYTES_SQL = `
  ${DETAIL_ROW_WIRE_FIXED_BYTES} + 2 * (${DETAIL_TEXT_RAW_BYTES_SQL}) +
  length(CAST(id AS BLOB)) +
  CASE WHEN actor_account_id IS NULL THEN 4
       ELSE length(CAST(actor_account_id AS BLOB)) END +
  CASE WHEN actor_employee_id IS NULL THEN 4
       ELSE length(CAST(actor_employee_id AS BLOB)) END +
  length(CAST(created_at AS BLOB))
`

function compactLayoutLengthSql(column: DetailTextColumn): string {
  return (
    `CASE typeof(${column}) WHEN 'text' THEN length(CAST(${column} AS BLOB)) ` +
    `WHEN 'null' THEN -1 ELSE -2 END`
  )
}

export const DETAIL_COMPACT_LAYOUT_COLUMNS = DETAIL_TEXT_COLUMNS.map(
  (column) => `${compactLayoutLengthSql(column)} AS ${column}_layout_bytes`,
).join(", ")

export const DETAIL_COMPACT_TEXT_BYTES_SQL = DETAIL_TEXT_COLUMNS.map(
  (column) => `CASE WHEN ${column}_layout_bytes >= 0 THEN ${column}_layout_bytes ELSE 0 END`,
).join(" + ")

export const DETAIL_COMPACT_MAX_TEXT_BYTES_SQL = `max(0, ${DETAIL_TEXT_COLUMNS.map(
  (column) => `${column}_layout_bytes`,
).join(", ")})`

export const DETAIL_COMPACT_STORAGE_OK_SQL = `
  typeof(id) = 'integer' AND
  typeof(created_at) = 'integer' AND
  (typeof(actor_account_id) = 'text' OR typeof(actor_account_id) = 'null') AND
  (typeof(actor_employee_id) = 'text' OR typeof(actor_employee_id) = 'null') AND
  ${DETAIL_TEXT_COLUMNS.map((column) => `${column}_layout_bytes >= -1`).join(" AND\n  ")}
`

/**
 * One compact raw row has 32 positional fields. This expression counts JSON array framing,
 * decimal integers, length sentinels and a transport margin; exact HEX bytes are added below.
 */
export const DETAIL_COMPACT_BASE_WIRE_BYTES_SQL = `
  ${2 + 31 + 4 + 1 + 64} +
  length(CAST(id AS BLOB)) +
  length(CAST(created_at AS BLOB)) +
  CASE WHEN actor_account_id IS NULL THEN 4
       ELSE length(CAST(actor_account_id AS BLOB)) END +
  CASE WHEN actor_employee_id IS NULL THEN 4
       ELSE length(CAST(actor_employee_id AS BLOB)) END +
  ${DETAIL_TEXT_COLUMNS.map((column) => `length(CAST(${column}_layout_bytes AS BLOB))`).join(
    " +\n  ",
  )}
`

export const DETAIL_COMPACT_EXACT_VALUE_BYTES_SQL = DETAIL_TEXT_COLUMNS.map(
  (column) =>
    `CASE WHEN ${column}_layout_bytes < 0 THEN 4 ` + `ELSE 2 + 2 * ${column}_layout_bytes END`,
).join(" +\n  ")

export const DETAIL_COMPACT_DESCRIPTOR_VALUE_BYTES = DETAIL_TEXT_COLUMNS.length * 4

function textHexReadSelect(columns: ReadonlyArray<string>): string {
  return columns
    .flatMap((column) => [
      `typeof(${column}) AS ${column}_type`,
      `CASE WHEN ${column} IS NULL THEN NULL ` +
        `ELSE hex(CAST(${column} AS BLOB)) END AS ${column}_value`,
    ])
    .join(", ")
}

export const SUMMARY_HEX_SELECT_COLUMNS = [
  "id",
  "actor_account_id",
  "actor_employee_id",
  "created_at",
  textHexReadSelect(SUMMARY_TEXT_COLUMNS),
].join(", ")

export const DETAIL_HEX_SELECT_COLUMNS = [
  "id",
  "actor_account_id",
  "actor_employee_id",
  "created_at",
  textHexReadSelect(DETAIL_TEXT_COLUMNS),
].join(", ")
