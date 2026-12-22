import { type SQL, sql } from "drizzle-orm"
import {
  type AuditEventFilters,
  type KeysetPosition,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/audit-event.adapter"
import { type AuditCursorAnchor } from "@open-base/core/company/audit/lib/audit-cursor"
import {
  SUMMARY_DESCRIPTOR_LAYOUT_COLUMNS,
  SUMMARY_WIRE_BYTES_SQL,
  SUMMARY_TEXT_RAW_BYTES_SQL,
  SUMMARY_MAX_TEXT_BYTES_SQL,
  SUMMARY_STORAGE_OK_SQL,
  AUDIT_EVENT_SOURCE_SQL,
  SEARCH_SUMMARY_WIRE_BUDGET_BYTES,
  DETAIL_TEXT_COLUMNS,
  DETAIL_COMPACT_LAYOUT_COLUMNS,
  DETAIL_COMPACT_TEXT_BYTES_SQL,
  DETAIL_COMPACT_MAX_TEXT_BYTES_SQL,
  DETAIL_COMPACT_STORAGE_OK_SQL,
  DETAIL_COMPACT_BASE_WIRE_BYTES_SQL,
  DETAIL_COMPACT_EXACT_VALUE_BYTES_SQL,
  DETAIL_COMPACT_DESCRIPTOR_VALUE_BYTES,
  D1_MAX_HEX_SOURCE_BYTES,
  D1_MAX_RESULT_VALUE_BYTES,
  D1_SEGMENT_QUERY_SOURCE_BYTES,
  EXPORT_MAX_SEGMENT_QUERIES,
  type DetailTextColumn,
  AUDIT_EVENT_RELATION,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-layout"
import {
  type AuditSummaryDescriptorRow,
  type AuditExportDescriptorRow,
  type AuditExportReadDescriptor,
  type AuditExportSegmentPlanItem,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-rows"
import { auditErrors } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-errors"

type SqlParts = { clauses: SQL[] }
type AuditFilterColumn =
  | "actor_account_id"
  | "action"
  | "target_type"
  | "target_id"
  | "outcome"
  | "created_at"
  | "id"
type AuditFilterOperator = "=" | ">=" | "<" | "<="

function addBoundClause(
  parts: SqlParts,
  column: AuditFilterColumn,
  operator: AuditFilterOperator,
  value: string | number,
) {
  // 演算子は上の固定の型だけを受け付ける。
  parts.clauses.push(sql`${sql.identifier(column)} ${sql.raw(operator)} ${value}`)
}

function filterSql(filters: AuditEventFilters): SqlParts {
  const parts: SqlParts = { clauses: [] }

  if (filters.actorAccountId !== undefined) {
    addBoundClause(parts, "actor_account_id", "=", filters.actorAccountId)
  }
  if (filters.action !== undefined) {
    addBoundClause(parts, "action", "=", filters.action)
  }
  if (filters.targetType !== undefined) {
    addBoundClause(parts, "target_type", "=", filters.targetType)
  }
  if (filters.targetId !== undefined) {
    addBoundClause(parts, "target_id", "=", filters.targetId)
  }
  if (filters.outcome !== undefined) {
    addBoundClause(parts, "outcome", "=", filters.outcome)
  }
  if (filters.fromEpoch !== undefined) {
    addBoundClause(parts, "created_at", ">=", filters.fromEpoch)
  }
  if (filters.toEpoch !== undefined) {
    addBoundClause(parts, "created_at", "<", filters.toEpoch)
  }

  return parts
}

function addCursorClause(parts: SqlParts, cursor: KeysetPosition): void {
  const comparison = cursor.direction === "next" ? sql`<` : sql`>`
  parts.clauses.push(
    sql`(created_at ${comparison} ${cursor.createdAt} OR (created_at = ${cursor.createdAt} AND id ${comparison} ${cursor.id}))`,
  )
}

function addSnapshotClause(parts: SqlParts, snapshotMaxId: number): void {
  addBoundClause(parts, "id", "<=", snapshotMaxId)
}

function addInclusiveRangeClause(
  parts: SqlParts,
  first: AuditCursorAnchor,
  last: AuditCursorAnchor,
): void {
  parts.clauses.push(
    sql`(created_at < ${first[0]} OR (created_at = ${first[0]} AND id <= ${first[1]}))`,
  )
  parts.clauses.push(
    sql`(created_at > ${last[0]} OR (created_at = ${last[0]} AND id >= ${last[1]}))`,
  )
}

function whereSql(parts: SqlParts): SQL {
  return parts.clauses.length === 0 ? sql`` : sql`WHERE ${sql.join(parts.clauses, sql` AND `)}`
}

function summaryDescriptorSql(
  parts: SqlParts,
  ascending: boolean,
  limit: number,
  snapshotMaxId: number | null,
): SQL {
  const snapshotSql =
    snapshotMaxId === null
      ? sql`(SELECT MAX(rowid) FROM company_audit_events)`
      : sql`${snapshotMaxId}`
  const order = ascending ? sql`ASC` : sql`DESC`

  return sql`SELECT id, created_at, ${sql.raw(SUMMARY_DESCRIPTOR_LAYOUT_COLUMNS)},
                 (${sql.raw(SUMMARY_WIRE_BYTES_SQL)}) AS wire_bytes,
                 (${sql.raw(SUMMARY_TEXT_RAW_BYTES_SQL)}) AS raw_bytes,
                 (${sql.raw(SUMMARY_MAX_TEXT_BYTES_SQL)}) AS max_text_bytes,
                 (${sql.raw(SUMMARY_STORAGE_OK_SQL)}) AS storage_ok,
                 ${snapshotSql} AS snapshot_max_id
          FROM ${AUDIT_EVENT_SOURCE_SQL} ${whereSql(parts)}
          ORDER BY created_at ${order}, id ${order} LIMIT ${limit}`
}

function admitSummaryDescriptors(
  descriptors: ReadonlyArray<AuditSummaryDescriptorRow>,
  limit: number,
): ReadonlyArray<AuditSummaryDescriptorRow> {
  const first = descriptors[0]
  if (first !== undefined && first.wire_bytes + 2 > SEARCH_SUMMARY_WIRE_BUDGET_BYTES) {
    throw auditErrors.unavailable(new Error("audit summary row exceeds the response budget"))
  }

  const admitted: AuditSummaryDescriptorRow[] = []
  let estimatedArrayBytes = 2
  for (const descriptor of descriptors) {
    if (admitted.length >= limit) {
      break
    }

    const separatorBytes = admitted.length === 0 ? 0 : 1
    if (
      estimatedArrayBytes + separatorBytes + descriptor.wire_bytes >
      SEARCH_SUMMARY_WIRE_BUDGET_BYTES
    ) {
      break
    }

    admitted.push(descriptor)
    estimatedArrayBytes += separatorBytes + descriptor.wire_bytes
  }

  return admitted
}

function exportDescriptorSql(parts: SqlParts, limit: number, wireByteBudget: number): SQL {
  return sql`WITH layout AS (
            SELECT id, created_at, actor_account_id, actor_employee_id,
                   ${sql.raw(DETAIL_TEXT_COLUMNS.join(", "))}, ${sql.raw(DETAIL_COMPACT_LAYOUT_COLUMNS)}
            FROM ${AUDIT_EVENT_SOURCE_SQL} ${whereSql(parts)}
            ORDER BY created_at DESC, id DESC
            LIMIT ${limit}
          ), measured AS (
            SELECT *, (${sql.raw(DETAIL_COMPACT_TEXT_BYTES_SQL)}) AS text_bytes,
                   (${sql.raw(DETAIL_COMPACT_MAX_TEXT_BYTES_SQL)}) AS max_text_bytes,
                   (${sql.raw(DETAIL_COMPACT_STORAGE_OK_SQL)}) AS storage_ok,
                   (${sql.raw(DETAIL_COMPACT_BASE_WIRE_BYTES_SQL)}) AS compact_base_bytes
            FROM layout
          ), sized AS (
            SELECT *,
                   text_bytes +
                     CASE WHEN actor_account_id IS NULL THEN 0
                          ELSE length(CAST(actor_account_id AS BLOB)) END +
                     CASE WHEN actor_employee_id IS NULL THEN 0
                          ELSE length(CAST(actor_employee_id AS BLOB)) END +
                     length(CAST(created_at AS BLOB)) AS raw_bytes,
                   compact_base_bytes + (${sql.raw(DETAIL_COMPACT_EXACT_VALUE_BYTES_SQL)})
                     AS exact_wire_bytes,
                   compact_base_bytes + ${sql.raw(String(DETAIL_COMPACT_DESCRIPTOR_VALUE_BYTES))}
                     AS descriptor_wire_bytes
            FROM measured
          ), projected AS (
            SELECT *,
                   CASE WHEN storage_ok = 1
                              AND max_text_bytes <= ${sql.raw(String(D1_MAX_HEX_SOURCE_BYTES))}
                              AND exact_wire_bytes < ${sql.raw(String(D1_MAX_RESULT_VALUE_BYTES))}
                        THEN 1 ELSE 0 END AS is_exact
            FROM sized
          ), bounded AS (
            SELECT *,
                   SUM((CASE WHEN is_exact = 1 THEN exact_wire_bytes
                             ELSE descriptor_wire_bytes END) + 1) OVER (
                     ORDER BY created_at DESC, id DESC ROWS UNBOUNDED PRECEDING
                   ) AS cumulative_wire_bytes,
                   ROW_NUMBER() OVER (ORDER BY created_at DESC, id DESC) AS row_number
            FROM projected
          )
          SELECT row_number, id, created_at, actor_account_id, actor_employee_id, is_exact,
                 ${sql.raw(DETAIL_TEXT_COLUMNS.map((column) => `${column}_layout_bytes`).join(", "))},
                 ${sql.raw(
                   DETAIL_TEXT_COLUMNS.map(
                     (column) =>
                       `CASE WHEN is_exact = 1 AND ${column}_layout_bytes >= 0 ` +
                       `THEN hex(CAST(${column} AS BLOB)) ELSE NULL END`,
                   ).join(", "),
                 )}
          FROM bounded
          WHERE cumulative_wire_bytes <= ${wireByteBudget - 2}
          ORDER BY created_at DESC, id DESC`
}

function detailIdsJson(rows: ReadonlyArray<AuditExportDescriptorRow>): string {
  return JSON.stringify(rows.map((row) => row.id))
}

function summaryIdsJson(rows: ReadonlyArray<AuditSummaryDescriptorRow>): string {
  return JSON.stringify(rows.map((row) => row.id))
}

function canLoadExactHexProjection(descriptor: {
  max_text_bytes: number
  wire_bytes: number
}): boolean {
  // Each source slice stays at or below 999,000 bytes so its HEX value plus projection
  // metadata remains strictly below D1's 2,000,000-byte result-row limit. The descriptor's
  // wire_bytes is the conservative full exact-HEX row estimate, so it also bounds combined
  // medium-width columns that are individually safe but unsafe when projected together.
  return (
    descriptor.max_text_bytes <= D1_MAX_HEX_SOURCE_BYTES &&
    descriptor.wire_bytes < D1_MAX_RESULT_VALUE_BYTES
  )
}

function exportSegmentPlanGroups(
  descriptors: ReadonlyArray<AuditExportReadDescriptor>,
): ReadonlyArray<ReadonlyArray<AuditExportSegmentPlanItem>> {
  const groups: AuditExportSegmentPlanItem[][] = []
  let group: AuditExportSegmentPlanItem[] = []
  let groupRemaining = D1_SEGMENT_QUERY_SOURCE_BYTES
  let planOrdinal = 0
  let totalSourceBytes = 0

  for (const descriptorEntry of descriptors.entries()) {
    const descriptor = descriptorEntry[1]
    if (descriptor.exactHex !== null) {
      continue
    }
    for (const column of descriptor.byteLengths.entries()) {
      const byteLength = column[1]
      if (byteLength === null || byteLength === 0) {
        continue
      }
      totalSourceBytes += byteLength
      let offset = 0
      while (offset < byteLength) {
        const expectedBytes = Math.min(byteLength - offset, D1_MAX_HEX_SOURCE_BYTES, groupRemaining)
        if (expectedBytes <= 0) {
          throw auditErrors.unavailable(new Error("audit segment planner made no progress"))
        }
        group.push({
          planOrdinal,
          descriptorOrdinal: descriptorEntry[0],
          id: descriptor.id,
          createdAt: descriptor.createdAt,
          actorAccountId: descriptor.actorAccountId,
          actorEmployeeId: descriptor.actorEmployeeId,
          columnIndex: column[0],
          offset,
          expectedBytes,
          columnBytes: byteLength,
        })
        planOrdinal += 1
        offset += expectedBytes
        groupRemaining -= expectedBytes

        if (groupRemaining === 0) {
          groups.push(group)
          group = []
          groupRemaining = D1_SEGMENT_QUERY_SOURCE_BYTES
        }
      }
    }
  }
  if (group.length > 0) {
    groups.push(group)
  }

  // The planner fills each group exactly except the last. Since accepted exports have at most
  // 16 MiB of raw source text, ceil(16 MiB / 1,998,000) = 9 segment queries is a hard maximum.
  const exactGroupCount = Math.ceil(totalSourceBytes / D1_SEGMENT_QUERY_SOURCE_BYTES)
  if (groups.length !== exactGroupCount || groups.length > EXPORT_MAX_SEGMENT_QUERIES) {
    throw auditErrors.unavailable(new Error("audit segment query budget invariant failed"))
  }
  return groups
}

function exportSegmentPlanJson(group: ReadonlyArray<AuditExportSegmentPlanItem>): string {
  return JSON.stringify(
    group.map((item) => [
      item.planOrdinal,
      item.descriptorOrdinal,
      item.id,
      item.createdAt,
      item.actorAccountId,
      item.actorEmployeeId,
      item.columnIndex,
      item.offset,
      item.expectedBytes,
      item.columnBytes,
    ]),
  )
}

function segmentColumnCase(expression: (column: DetailTextColumn) => string): string {
  return (
    `CASE p.column_index ` +
    DETAIL_TEXT_COLUMNS.map((column, index) => `WHEN ${index} THEN ${expression(column)}`).join(
      " ",
    ) +
    ` ELSE NULL END`
  )
}

function exportSegmentSql(planJson: string): SQL {
  return sql`
  WITH plan AS (
    SELECT CAST(json_extract(value, '$[0]') AS INTEGER) AS plan_ordinal,
           CAST(json_extract(value, '$[1]') AS INTEGER) AS descriptor_ordinal,
           CAST(json_extract(value, '$[2]') AS INTEGER) AS id,
           CAST(json_extract(value, '$[3]') AS INTEGER) AS created_at,
           CAST(json_extract(value, '$[4]') AS TEXT) AS actor_account_id,
           CAST(json_extract(value, '$[5]') AS TEXT) AS actor_employee_id,
           CAST(json_extract(value, '$[6]') AS INTEGER) AS column_index,
           CAST(json_extract(value, '$[7]') AS INTEGER) AS byte_offset,
           CAST(json_extract(value, '$[8]') AS INTEGER) AS expected_bytes,
           CAST(json_extract(value, '$[9]') AS INTEGER) AS column_bytes
    FROM json_each(${planJson})
  )
  SELECT p.plan_ordinal, p.descriptor_ordinal,
         a.id, a.created_at, a.actor_account_id, a.actor_employee_id,
         p.column_index, p.byte_offset, p.expected_bytes,
         ${sql.raw(segmentColumnCase((column) => `typeof(a.${column})`))},
         ${sql.raw(
           segmentColumnCase(
             (column) =>
               `CASE WHEN a.${column} IS NULL THEN NULL ` +
               `ELSE length(CAST(a.${column} AS BLOB)) END`,
           ),
         )},
         ${sql.raw(
           segmentColumnCase(
             (column) =>
               `hex(substr(CAST(a.${column} AS BLOB), ` + `p.byte_offset + 1, p.expected_bytes))`,
           ),
         )}
  FROM plan p
  JOIN (${sql.raw(AUDIT_EVENT_RELATION)}) a ON a.id = p.id
  ORDER BY p.plan_ordinal
`
}

export const auditStatements = Object.freeze({
  filterSql,
  addCursorClause,
  addSnapshotClause,
  addInclusiveRangeClause,
  summaryDescriptorSql,
  admitSummaryDescriptors,
  exportDescriptorSql,
  detailIdsJson,
  summaryIdsJson,
  canLoadExactHexProjection,
  exportSegmentPlanGroups,
  exportSegmentPlanJson,
  exportSegmentSql,
})
