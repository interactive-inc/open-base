import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { AuditExportTooLargeError } from "@open-base/core/company/audit/domain/errors"
import { AuditCsvValue } from "@open-base/core/company/audit/domain/values/audit-csv.value"
import type { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"
import type { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import { AuditTextLayoutValue } from "@open-base/core/company/audit/domain/values/audit-text-layout.value"
import { AuditDetailAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-detail.adapter"
import { AuditEventSourceAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-event-source.adapter"
import { AuditTextAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-text.adapter"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type SQL, sql } from "drizzle-orm"
import { z } from "zod"

const TEXT_COLUMNS = AuditDetailAdapter.textColumns

const MAX_ROWS = 50_000
const PAGE_ROWS = 5_000
const PAGE_WIRE_BUDGET_BYTES = 4 * 1024 * 1024
const CHUNK_QUERY_BYTES = AuditTextLayoutValue.maxChunkBytes * 2
const MAX_CHUNK_QUERIES = Math.ceil(AuditCsvValue.maxBytes / CHUNK_QUERY_BYTES)

const headSchema = z.tuple([
  z.number().int().min(1).max(PAGE_ROWS),
  z.number().int().safe(),
  z
    .number()
    .int()
    .safe()
    .refine((value) => Number.isFinite(new Date(value * 1_000).getTime())),
  z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)).nullable(),
  z
    .string()
    .regex(/^\S{1,128}$/)
    .transform((value) => WorkforceIdValue.restore("employee", value))
    .nullable(),
  z.number().int().min(0).max(1),
])

const byteLengthsSchema = z.array(z.number().int().safe().min(-1)).length(TEXT_COLUMNS.length)

const hexValuesSchema = z.array(z.string().nullable()).length(TEXT_COLUMNS.length)

/** 書き出す一件。収まるものは本文を一緒に読み、収まらないものは大きさだけを持つ。 */
type ExportRow = Readonly<{
  id: number
  createdAt: number
  actorAccountId: AccountIdValue["value"] | null
  actorEmployeeId: EmployeeId | null
  byteLengths: ReadonlyArray<number | null>
  texts: ReadonlyArray<string | null> | null
  rawBytes: number
}>

/** 大きな本文の一つの断片。planOrdinalは問い合わせをまたいだ通し番号。 */
type Chunk = Readonly<{
  planOrdinal: number
  rowOrdinal: number
  id: number
  createdAt: number
  actorAccountId: AccountIdValue["value"] | null
  actorEmployeeId: EmployeeId | null
  columnIndex: number
  offset: number
  expectedBytes: number
  columnBytes: number
}>

type Props = Readonly<{ filters: AuditEventFiltersValue }>

/** 条件に合う監査の全文を、件数と大きさの上限の中で新しい順にすべて読む。 */
export class AuditExportAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ReadonlyArray<AuditEventDetailValue>> {
    const rows = await this.findRows(props.filters)
    const largeRows = rows.filter((row) => row.texts === null)
    const largeTexts = await this.loadLargeTexts(largeRows)
    const detail = new AuditDetailAdapter(this.c)
    const largeTextsById = new Map(largeRows.map((row, index) => [row.id, largeTexts[index]]))

    return rows.map((row) => {
      const texts = row.texts ?? largeTextsById.get(row.id)

      if (texts === undefined) {
        throw new Error("audit export result is incomplete")
      }

      return detail.toDetail({
        id: row.id,
        actor_account_id: row.actorAccountId,
        actor_employee_id: row.actorEmployeeId,
        created_at: row.createdAt,
        ...Object.fromEntries(TEXT_COLUMNS.map((column, index) => [column, texts[index]])),
      })
    })
  }

  private async findRows(filters: AuditEventFiltersValue): Promise<ReadonlyArray<ExportRow>> {
    const rows: ExportRow[] = []
    let rawBytes = 0

    while (true) {
      const remainingRows = MAX_ROWS - rows.length
      const previous = rows.at(-1)

      const loaded: ReadonlyArray<unknown> = await toD1Statement(
        this.c.env.DB,
        this.pageStatement(filters, previous, Math.min(PAGE_ROWS, remainingRows + 1)),
      ).raw()

      if (loaded.length === 0) {
        return rows
      }

      if (loaded.length > remainingRows) {
        throw new AuditExportTooLargeError()
      }

      for (const entry of loaded.entries()) {
        const row = this.toExportRow(entry[1], entry[0] + 1)
        const newer = rows.at(-1)

        if (
          newer !== undefined &&
          (row.createdAt > newer.createdAt ||
            (row.createdAt === newer.createdAt && row.id >= newer.id))
        ) {
          throw new Error("audit export rows are not strictly ordered")
        }

        rawBytes += row.rawBytes

        if (rawBytes > AuditCsvValue.maxRecordBytes) {
          throw new AuditExportTooLargeError()
        }

        rows.push(row)
      }
    }
  }

  /** 先に大きさを測り、一ページの上限に収まる件数だけ、本文か大きさを返す。 */
  private pageStatement(
    filters: AuditEventFiltersValue,
    previous: ExportRow | undefined,
    limit: number,
  ): SQL {
    const source = new AuditEventSourceAdapter(this.c)

    const conditions = [
      ...source.conditions(filters),
      ...(previous === undefined
        ? []
        : [
            source.beyond({
              direction: "next",
              createdAt: previous.createdAt,
              id: previous.id,
            }),
          ]),
    ]

    const layoutColumns = TEXT_COLUMNS.map(
      (column) =>
        `CASE typeof(${column}) WHEN 'text' THEN length(CAST(${column} AS BLOB)) ` +
        `WHEN 'null' THEN -1 ELSE -2 END AS ${column}_layout_bytes`,
    ).join(", ")

    const textBytes = TEXT_COLUMNS.map(
      (column) => `CASE WHEN ${column}_layout_bytes >= 0 THEN ${column}_layout_bytes ELSE 0 END`,
    ).join(" + ")

    const maxTextBytes = `max(0, ${TEXT_COLUMNS.map((column) => `${column}_layout_bytes`).join(", ")})`

    const storageOk = `
  typeof(id) = 'integer' AND
  typeof(created_at) = 'integer' AND
  (typeof(actor_account_id) = 'text' OR typeof(actor_account_id) = 'null') AND
  (typeof(actor_employee_id) = 'text' OR typeof(actor_employee_id) = 'null') AND
  ${TEXT_COLUMNS.map((column) => `${column}_layout_bytes >= -1`).join(" AND\n  ")}
`

    // 一行は32項目の配列。括弧、区切り、番号、印、通信の余裕を数え、本文の分は下で足す。
    const baseWireBytes = `
  ${2 + 31 + 4 + 1 + 64} +
  length(CAST(id AS BLOB)) +
  length(CAST(created_at AS BLOB)) +
  CASE WHEN actor_account_id IS NULL THEN 4
       ELSE length(CAST(actor_account_id AS BLOB)) END +
  CASE WHEN actor_employee_id IS NULL THEN 4
       ELSE length(CAST(actor_employee_id AS BLOB)) END +
  ${TEXT_COLUMNS.map((column) => `length(CAST(${column}_layout_bytes AS BLOB))`).join(" +\n  ")}
`

    const exactValueBytes = TEXT_COLUMNS.map(
      (column) =>
        `CASE WHEN ${column}_layout_bytes < 0 THEN 4 ELSE 2 + 2 * ${column}_layout_bytes END`,
    ).join(" +\n  ")

    const exactValues = TEXT_COLUMNS.map(
      (column) =>
        `CASE WHEN is_exact = 1 AND ${column}_layout_bytes >= 0 ` +
        `THEN hex(CAST(${column} AS BLOB)) ELSE NULL END`,
    ).join(", ")

    return sql`WITH layout AS (
            SELECT id, created_at, actor_account_id, actor_employee_id,
                   ${sql.raw(TEXT_COLUMNS.join(", "))}, ${sql.raw(layoutColumns)}
            FROM ${source.table} ${source.where(conditions)}
            ORDER BY created_at DESC, id DESC
            LIMIT ${limit}
          ), measured AS (
            SELECT *, (${sql.raw(textBytes)}) AS text_bytes,
                   (${sql.raw(maxTextBytes)}) AS max_text_bytes,
                   (${sql.raw(storageOk)}) AS storage_ok,
                   (${sql.raw(baseWireBytes)}) AS compact_base_bytes
            FROM layout
          ), sized AS (
            SELECT *,
                   compact_base_bytes + (${sql.raw(exactValueBytes)}) AS exact_wire_bytes,
                   compact_base_bytes + ${sql.raw(String(TEXT_COLUMNS.length * 4))}
                     AS layout_wire_bytes
            FROM measured
          ), projected AS (
            SELECT *,
                   CASE WHEN storage_ok = 1
                              AND max_text_bytes <= ${sql.raw(String(AuditTextLayoutValue.maxChunkBytes))}
                              AND exact_wire_bytes < ${sql.raw(String(AuditTextLayoutValue.maxRowBytes))}
                        THEN 1 ELSE 0 END AS is_exact
            FROM sized
          ), bounded AS (
            SELECT *,
                   SUM((CASE WHEN is_exact = 1 THEN exact_wire_bytes
                             ELSE layout_wire_bytes END) + 1) OVER (
                     ORDER BY created_at DESC, id DESC ROWS UNBOUNDED PRECEDING
                   ) AS cumulative_wire_bytes,
                   ROW_NUMBER() OVER (ORDER BY created_at DESC, id DESC) AS row_number
            FROM projected
          )
          SELECT row_number, id, created_at, actor_account_id, actor_employee_id, is_exact,
                 ${sql.raw(TEXT_COLUMNS.map((column) => `${column}_layout_bytes`).join(", "))},
                 ${sql.raw(exactValues)}
          FROM bounded
          WHERE cumulative_wire_bytes <= ${PAGE_WIRE_BUDGET_BYTES - 2}
          ORDER BY created_at DESC, id DESC`
  }

  private toExportRow(row: unknown, expectedRowNumber: number): ExportRow {
    const values = z
      .array(z.unknown())
      .length(6 + TEXT_COLUMNS.length * 2)
      .parse(row)

    const head = headSchema.parse(values.slice(0, 6))

    if (head[0] !== expectedRowNumber) {
      throw new Error("audit export order is invalid")
    }

    const byteLengths = byteLengthsSchema
      .parse(values.slice(6, 6 + TEXT_COLUMNS.length))
      .map((byteLength) => (byteLength === -1 ? null : byteLength))

    const hexValues = hexValuesSchema.parse(values.slice(6 + TEXT_COLUMNS.length))
    const isExact = head[5] === 1
    const text = new AuditTextAdapter(this.c)

    if (!isExact && hexValues.some((hex) => hex !== null)) {
      throw new Error("audit export returned text outside the row limit")
    }

    // 番号とnullと16進だけの行なので、文字数がそのまま大きさになる。
    if (isExact && JSON.stringify(values).length >= AuditTextLayoutValue.maxRowBytes) {
      throw new Error("audit export row exceeds the D1 result limit")
    }

    return {
      id: head[1],
      createdAt: head[2],
      actorAccountId: head[3],
      actorEmployeeId: head[4],
      byteLengths,
      // 16進は元の二倍の大きさになるため、ためずにその場で戻す。
      texts: isExact ? hexValues.map((hex, index) => text.toText(hex, byteLengths[index])) : null,
      rawBytes:
        byteLengths.reduce<number>((total, byteLength) => total + (byteLength ?? 0), 0) +
        (head[3]?.length ?? 0) +
        (head[4]?.length ?? 0) +
        String(head[2]).length,
    }
  }

  /** 監査は更新も削除もできないため、断片を読む間の同じ長さの書き換えは起きない。 */
  private async loadLargeTexts(
    rows: ReadonlyArray<ExportRow>,
  ): Promise<ReadonlyArray<ReadonlyArray<string | null>>> {
    const text = new AuditTextAdapter(this.c)

    const buffers = rows.map((row) =>
      row.byteLengths.map((byteLength) =>
        byteLength === null ? null : new Uint8Array(byteLength),
      ),
    )

    for (const group of this.planChunks(rows)) {
      const loaded: ReadonlyArray<unknown> = await toD1Statement(
        this.c.env.DB,
        this.chunkStatement(group),
      ).raw()

      if (loaded.length !== group.length) {
        throw new Error("audit chunk query returned missing or duplicate rows")
      }

      for (const entry of group.entries()) {
        const row = z.array(z.unknown()).length(12).parse(loaded[entry[0]])

        const expected: ReadonlyArray<unknown> = [
          entry[1].planOrdinal,
          entry[1].rowOrdinal,
          entry[1].id,
          entry[1].createdAt,
          entry[1].actorAccountId,
          entry[1].actorEmployeeId,
          entry[1].columnIndex,
          entry[1].offset,
          entry[1].expectedBytes,
          "text",
          entry[1].columnBytes,
        ]

        const buffer = buffers[entry[1].rowOrdinal]?.[entry[1].columnIndex]

        if (
          buffer === undefined ||
          buffer === null ||
          expected.some((value, index) => row[index] !== value)
        ) {
          throw new Error("audit chunk changed during read")
        }

        text.copyHex(row[11], entry[1].expectedBytes, buffer, entry[1].offset)
      }
    }

    return buffers.map((columns) =>
      columns.map((buffer) => (buffer === null ? null : text.decode(buffer))),
    )
  }

  /** 一回の問い合わせの上限まで詰めて断片を並べる。問い合わせの回数はCSVの上限から決まる。 */
  private planChunks(rows: ReadonlyArray<ExportRow>): ReadonlyArray<ReadonlyArray<Chunk>> {
    const groups: Chunk[][] = []
    let group: Chunk[] = []
    let remainingBytes: number = CHUNK_QUERY_BYTES
    let planOrdinal = 0

    for (const rowEntry of rows.entries()) {
      for (const column of rowEntry[1].byteLengths.entries()) {
        const columnBytes = column[1] ?? 0
        let offset = 0

        while (offset < columnBytes) {
          const expectedBytes = Math.min(
            columnBytes - offset,
            AuditTextLayoutValue.maxChunkBytes,
            remainingBytes,
          )

          group.push({
            planOrdinal,
            rowOrdinal: rowEntry[0],
            id: rowEntry[1].id,
            createdAt: rowEntry[1].createdAt,
            actorAccountId: rowEntry[1].actorAccountId,
            actorEmployeeId: rowEntry[1].actorEmployeeId,
            columnIndex: column[0],
            offset,
            expectedBytes,
            columnBytes,
          })

          planOrdinal += 1
          offset += expectedBytes
          remainingBytes -= expectedBytes

          if (remainingBytes === 0) {
            groups.push(group)
            group = []
            remainingBytes = CHUNK_QUERY_BYTES
          }
        }
      }
    }

    if (group.length > 0) {
      groups.push(group)
    }

    if (groups.length > MAX_CHUNK_QUERIES) {
      throw new Error("audit chunk query budget is exceeded")
    }

    return groups
  }

  private chunkStatement(group: ReadonlyArray<Chunk>): SQL {
    const planJson = JSON.stringify(
      group.map((chunk) => [
        chunk.planOrdinal,
        chunk.rowOrdinal,
        chunk.id,
        chunk.createdAt,
        chunk.actorAccountId,
        chunk.actorEmployeeId,
        chunk.columnIndex,
        chunk.offset,
        chunk.expectedBytes,
        chunk.columnBytes,
      ]),
    )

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
           ${sql.raw(this.chunkColumnCase((column) => `typeof(a.${column})`))},
           ${sql.raw(
             this.chunkColumnCase(
               (column) =>
                 `CASE WHEN a.${column} IS NULL THEN NULL ` +
                 `ELSE length(CAST(a.${column} AS BLOB)) END`,
             ),
           )},
           ${sql.raw(
             this.chunkColumnCase(
               (column) =>
                 `hex(substr(CAST(a.${column} AS BLOB), ` + `p.byte_offset + 1, p.expected_bytes))`,
             ),
           )}
    FROM plan p
    JOIN (${new AuditEventSourceAdapter(this.c).relation}) a ON a.id = p.id
    ORDER BY p.plan_ordinal
  `
  }

  private chunkColumnCase(expression: (column: string) => string): string {
    const cases = TEXT_COLUMNS.map((column, index) => `WHEN ${index} THEN ${expression(column)}`)

    return `CASE p.column_index ${cases.join(" ")} ELSE NULL END`
  }
}
