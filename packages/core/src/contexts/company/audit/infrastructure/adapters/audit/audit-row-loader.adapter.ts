import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type AuditSummaryDescriptorRow,
  type AuditSummaryDatabaseRow,
  type AuditExportDescriptorRow,
  type AuditDetailDatabaseRow,
  type AuditExportReadDescriptor,
  FATAL_UTF8_DECODER,
  auditRows,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-rows"
import { sql, type SQL } from "drizzle-orm"
import { auditStatements } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-statements"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import {
  SUMMARY_HEX_SELECT_COLUMNS,
  AUDIT_EVENT_SOURCE_SQL,
  SUMMARY_TEXT_COLUMNS,
  DETAIL_HEX_SELECT_COLUMNS,
  DETAIL_TEXT_COLUMNS,
  D1_MAX_HEX_SOURCE_BYTES,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-layout"
import { auditDecoding } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-decoding"
import { type AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"

export class AuditRowLoaderAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async loadExactSummaries(
    descriptors: ReadonlyArray<AuditSummaryDescriptorRow>,
    ascending: boolean,
  ): Promise<ReadonlyArray<AuditSummaryDatabaseRow>> {
    const order = ascending ? sql`ASC` : sql`DESC`
    const hexDescriptors = descriptors.filter(auditStatements.canLoadExactHexProjection)

    const segmentedDescriptors = descriptors.filter(
      (descriptor) => !auditStatements.canLoadExactHexProjection(descriptor),
    )

    const rows: AuditSummaryDatabaseRow[] = []

    if (hexDescriptors.length > 0) {
      const summaryResult = await toD1Statement(
        this.c.env.DB,
        sql`SELECT ${sql.raw(SUMMARY_HEX_SELECT_COLUMNS)}
         FROM ${AUDIT_EVENT_SOURCE_SQL}
         WHERE id IN (SELECT value FROM json_each(${auditStatements.summaryIdsJson(hexDescriptors)}))
         ORDER BY created_at ${order}, id ${order}`,
      ).all()

      if (!summaryResult.success) {
        throw new Error("audit summary query did not succeed")
      }

      auditDecoding.validateExactProjectionLayout(
        summaryResult.results,
        hexDescriptors,
        SUMMARY_TEXT_COLUMNS,
      )

      rows.push(...auditDecoding.parseEncodedSummaryRows(summaryResult.results))
    }

    for (const descriptor of segmentedDescriptors) {
      rows.push(await this.loadSegmentedSummary(descriptor))
    }

    const rowsById = new Map(rows.map((row) => [row.id, row]))
    const ordered = descriptors.map((descriptor) => rowsById.get(descriptor.id))

    if (
      ordered.some((row) => row === undefined) ||
      rows.length !== descriptors.length ||
      ordered.some(
        (row, index) =>
          row?.id !== descriptors[index]?.id || row?.created_at !== descriptors[index]?.created_at,
      )
    ) {
      throw new Error("audit summary rows changed during read")
    }

    return ordered as AuditSummaryDatabaseRow[]
  }

  private async loadExactDetails(
    descriptors: ReadonlyArray<AuditExportDescriptorRow>,
  ): Promise<ReadonlyArray<AuditDetailDatabaseRow>> {
    const detailResult = await toD1Statement(
      this.c.env.DB,
      sql`SELECT ${sql.raw(DETAIL_HEX_SELECT_COLUMNS)}
       FROM ${AUDIT_EVENT_SOURCE_SQL}
       WHERE id IN (SELECT value FROM json_each(${auditStatements.detailIdsJson(descriptors)}))
       ORDER BY created_at DESC, id DESC`,
    ).all()

    if (!detailResult.success) {
      throw new Error("audit detail query did not succeed")
    }

    auditDecoding.validateExactProjectionLayout(
      detailResult.results,
      descriptors,
      DETAIL_TEXT_COLUMNS,
    )

    const rows = auditDecoding.parseEncodedDetailRows(detailResult.results)

    if (
      rows.length !== descriptors.length ||
      rows.some(
        (row, index) =>
          row.id !== descriptors[index]?.id || row.created_at !== descriptors[index]?.created_at,
      )
    ) {
      throw new Error("audit detail rows changed during read")
    }

    return rows
  }

  async loadDescriptorDetails(
    descriptors: ReadonlyArray<AuditExportDescriptorRow>,
  ): Promise<ReadonlyArray<AuditDetailDatabaseRow>> {
    const hexDescriptors = descriptors.filter(auditStatements.canLoadExactHexProjection)
    const rows: AuditDetailDatabaseRow[] = []

    if (hexDescriptors.length > 0) {
      rows.push(...(await this.loadExactDetails(hexDescriptors)))
    }

    for (const descriptor of descriptors) {
      if (auditStatements.canLoadExactHexProjection(descriptor)) {
        continue
      }

      rows.push(await this.loadSegmentedDetail(descriptor))
    }

    const rowsById = new Map(rows.map((row) => [row.id, row]))
    const ordered = descriptors.map((descriptor) => rowsById.get(descriptor.id))

    if (
      rows.length !== descriptors.length ||
      ordered.some(
        (row, index) =>
          row?.id !== descriptors[index]?.id || row?.created_at !== descriptors[index]?.created_at,
      )
    ) {
      throw new Error("audit detail rows changed during bounded read")
    }

    return ordered as AuditDetailDatabaseRow[]
  }

  async loadSegmentedExportDetails(
    descriptors: ReadonlyArray<AuditExportReadDescriptor>,
  ): Promise<ReadonlyArray<AuditDetailDatabaseRow>> {
    const rows: Array<AuditDetailDatabaseRow | undefined> = Array.from({
      length: descriptors.length,
    })

    const buffers: Array<ReadonlyArray<Uint8Array | null> | undefined> = Array.from({
      length: descriptors.length,
    })

    for (const entry of descriptors.entries()) {
      if (entry[1].exactHex !== null) {
        throw new Error("audit exact descriptor reached the segmented loader")
      }

      buffers[entry[0]] = entry[1].byteLengths.map((byteLength) =>
        byteLength === null ? null : new Uint8Array(byteLength),
      )
    }

    // The production no-update/no-delete triggers are the trust boundary between segment groups.
    // Identity/layout checks fail closed, but a same-length valid rewrite is intentionally not hashed.
    for (const group of auditStatements.exportSegmentPlanGroups(descriptors)) {
      const raw = (await toD1Statement(
        this.c.env.DB,
        auditStatements.exportSegmentSql(auditStatements.exportSegmentPlanJson(group)),
      ).raw()) as ReadonlyArray<unknown>

      if (raw.length !== group.length) {
        throw new Error("audit segment query returned missing or duplicate rows")
      }

      for (const entry of raw.entries()) {
        const row = entry[1]
        const expected = group[entry[0]]

        if (expected === undefined || !Array.isArray(row) || row.length !== 12) {
          throw new Error("audit segment projection is invalid")
        }

        const expectedPrefix: ReadonlyArray<unknown> = [
          expected.planOrdinal,
          expected.descriptorOrdinal,
          expected.id,
          expected.createdAt,
          expected.actorAccountId,
          expected.actorEmployeeId,
          expected.columnIndex,
          expected.offset,
          expected.expectedBytes,
        ]

        if (expectedPrefix.some((value, field) => row[field] !== value)) {
          throw new Error("audit segment identity or order changed during read")
        }

        if (row[9] !== "text" || row[10] !== expected.columnBytes) {
          throw new Error("audit segment storage or length changed during read")
        }

        const descriptorBuffers = buffers[expected.descriptorOrdinal]
        const destination = descriptorBuffers?.[expected.columnIndex]

        if (destination === undefined || destination === null || typeof row[11] !== "string") {
          throw new Error("audit segment buffer is missing")
        }

        auditDecoding.decodeHexInto(row[11], expected.expectedBytes, destination, expected.offset)
      }
    }

    for (const entry of descriptors.entries()) {
      const descriptorBuffers = buffers[entry[0]]

      if (descriptorBuffers === undefined) {
        throw new Error("audit segment buffers are missing")
      }

      const text: Record<string, string | null> = {}

      for (const entry of DETAIL_TEXT_COLUMNS.entries()) {
        const bytes = descriptorBuffers[entry[0]]

        text[entry[1]] = bytes === null ? null : FATAL_UTF8_DECODER.decode(bytes)
      }

      const parsed = auditRows.parseDetailRows([
        {
          id: entry[1].id,
          actor_account_id: entry[1].actorAccountId,
          actor_employee_id: entry[1].actorEmployeeId,
          created_at: entry[1].createdAt,
          ...text,
        },
      ])[0]

      if (parsed === undefined) {
        throw new Error("audit segmented export row is missing")
      }

      rows[entry[0]] = parsed
    }

    if (rows.some((row) => row === undefined)) {
      throw new Error("audit export row reconstruction is incomplete")
    }

    return rows as AuditDetailDatabaseRow[]
  }

  private async loadSegmentedText(
    descriptor: {
      id: number
      actor_account_id: AccountId | null
      actor_employee_id: EmployeeId | null
      created_at: number
    } & Record<string, unknown>,
    columns: ReadonlyArray<string>,
  ): Promise<Record<string, string | null>> {
    // As above, immutable audit_logs triggers rule out same-length content changes between reads.
    const buffers = new Map<string, Uint8Array>()
    const offsets = new Map<string, number>()
    const text: Record<string, string | null> = {}

    for (const column of columns) {
      const byteLength = descriptor[`${column}_bytes`]
      const storageType = descriptor[`${column}_type`]

      if (storageType === "null" && byteLength === null) {
        text[column] = null

        continue
      }

      if (
        storageType !== "text" ||
        typeof byteLength !== "number" ||
        !Number.isSafeInteger(byteLength) ||
        byteLength < 0
      ) {
        throw new Error("audit segmented text layout is invalid")
      }

      buffers.set(column, new Uint8Array(byteLength))
      offsets.set(column, 0)
    }

    while ([...buffers].some((entry) => (offsets.get(entry[0]) ?? 0) < entry[1].length)) {
      let sourceBudget = D1_MAX_HEX_SOURCE_BYTES

      const selections: Array<{
        column: string
        offset: number
        expectedBytes: number
      }> = []

      const projections: SQL[] = [
        sql`id`,
        sql`created_at`,
        sql`actor_account_id`,
        sql`actor_employee_id`,
      ]

      for (const column of columns) {
        const bytes = buffers.get(column)

        if (bytes === undefined || sourceBudget === 0) {
          continue
        }

        const offset = offsets.get(column) ?? 0
        const expectedBytes = Math.min(bytes.length - offset, sourceBudget)

        if (expectedBytes <= 0) {
          continue
        }

        // 列名は監査の固定の列の一覧から選ぶ。
        const name = sql.raw(column)

        projections.push(sql`typeof(${name}) AS ${sql.raw(`${column}_type`)}`)

        projections.push(
          sql`CASE WHEN ${name} IS NULL THEN NULL ELSE length(CAST(${name} AS BLOB)) END AS ${sql.raw(`${column}_bytes`)}`,
        )

        projections.push(
          sql`hex(substr(CAST(${name} AS BLOB), ${offset + 1}, ${expectedBytes})) AS ${sql.raw(`${column}_chunk_hex`)}`,
        )

        selections.push({ column, offset, expectedBytes })
        sourceBudget -= expectedBytes
      }

      if (selections.length === 0) {
        throw new Error("audit segmented text read made no progress")
      }

      const segmentResult = await toD1Statement(
        this.c.env.DB,
        sql`SELECT ${sql.join(projections, sql`, `)} FROM ${AUDIT_EVENT_SOURCE_SQL} WHERE id = ${descriptor.id} LIMIT 1`,
      ).all()

      if (!segmentResult.success || segmentResult.results.length !== 1) {
        throw new Error("audit text segment query did not succeed")
      }

      const result = segmentResult.results[0]

      if (typeof result !== "object" || result === null || Array.isArray(result)) {
        throw new Error("audit text segment is invalid")
      }

      const row = result as Record<string, unknown>

      if (
        row.id !== descriptor.id ||
        row.created_at !== descriptor.created_at ||
        row.actor_account_id !== descriptor.actor_account_id ||
        row.actor_employee_id !== descriptor.actor_employee_id
      ) {
        throw new Error("audit text segment changed during read")
      }

      for (const selection of selections) {
        if (
          row[`${selection.column}_type`] !== "text" ||
          row[`${selection.column}_bytes`] !== descriptor[`${selection.column}_bytes`]
        ) {
          throw new Error("audit text segment storage changed during read")
        }

        const chunkHex = row[`${selection.column}_chunk_hex`]
        const bytes = buffers.get(selection.column)

        if (bytes === undefined) {
          throw new Error("audit text segment buffer is missing")
        }

        if (typeof chunkHex !== "string") {
          throw new Error("audit text segment hex is missing")
        }

        auditDecoding.decodeHexInto(chunkHex, selection.expectedBytes, bytes, selection.offset)
        offsets.set(selection.column, selection.offset + selection.expectedBytes)
      }
    }

    for (const entry of buffers) {
      text[entry[0]] = FATAL_UTF8_DECODER.decode(entry[1])
    }

    return text
  }

  private async loadSegmentedSummary(
    descriptor: AuditSummaryDescriptorRow,
  ): Promise<AuditSummaryDatabaseRow> {
    const text = await this.loadSegmentedText(descriptor, SUMMARY_TEXT_COLUMNS)

    const rows = auditRows.parseSummaryRows([
      {
        id: descriptor.id,
        actor_account_id: descriptor.actor_account_id,
        actor_employee_id: descriptor.actor_employee_id,
        created_at: descriptor.created_at,
        ...text,
      },
    ])

    const row = rows[0]

    if (row === undefined) {
      throw new Error("audit segmented summary is missing")
    }

    return row
  }

  private async loadSegmentedDetail(
    descriptor: AuditExportDescriptorRow,
  ): Promise<AuditDetailDatabaseRow> {
    const text = await this.loadSegmentedText(descriptor, DETAIL_TEXT_COLUMNS)

    const rows = auditRows.parseDetailRows([
      {
        id: descriptor.id,
        actor_account_id: descriptor.actor_account_id,
        actor_employee_id: descriptor.actor_employee_id,
        created_at: descriptor.created_at,
        ...text,
      },
    ])

    const row = rows[0]

    if (row === undefined) {
      throw new Error("audit segmented detail is missing")
    }

    return row
  }
}
