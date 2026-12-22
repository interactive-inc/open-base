import {
  UPPER_HEX,
  FATAL_UTF8_DECODER,
  type AuditSummaryDatabaseRow,
  auditSummaryDatabaseRowSchema,
  type AuditDetailDatabaseRow,
  type AuditExportReadDescriptor,
  auditRows,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-rows"
import { auditErrors } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-errors"
import { type AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import {
  SUMMARY_TEXT_COLUMNS,
  DETAIL_TEXT_COLUMNS,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-layout"
import {
  type AuditEventSummary,
  type AuditEventDetail,
} from "@open-base/core/company/audit/domain/values/company-audit-event.value"

function decodeHexInto(
  chunkHex: string,
  expectedBytes: number,
  destination: Uint8Array,
  destinationOffset: number,
): void {
  if (chunkHex.length !== expectedBytes * 2 || !UPPER_HEX.test(chunkHex)) {
    throw auditErrors.unavailable(new Error("audit text segment is incomplete"))
  }

  for (let index = 0; index < expectedBytes; index += 1) {
    const byte = Number.parseInt(chunkHex.slice(index * 2, index * 2 + 2), 16)
    if (!Number.isInteger(byte)) {
      throw auditErrors.unavailable(new Error("audit text segment is invalid"))
    }
    destination[destinationOffset + index] = byte
  }
}

function decodeHexText(value: unknown): string {
  if (typeof value !== "string" || value.length % 2 !== 0 || !UPPER_HEX.test(value)) {
    throw auditErrors.unavailable(new Error("audit text hex is invalid"))
  }
  const bytes = new Uint8Array(value.length / 2)
  decodeHexInto(value, bytes.byteLength, bytes, 0)
  return FATAL_UTF8_DECODER.decode(bytes)
}

function validateExactProjectionLayout(
  results: ReadonlyArray<unknown>,
  descriptors: ReadonlyArray<{
    id: number
    created_at: number
    actor_account_id: AccountId | null
    actor_employee_id: EmployeeId | null
  }>,
  columns: ReadonlyArray<string>,
): void {
  if (results.length !== descriptors.length) {
    throw auditErrors.unavailable(new Error("audit exact projection row count changed"))
  }
  for (const entry of results.entries()) {
    const descriptor = descriptors[entry[0]]
    if (
      descriptor === undefined ||
      typeof entry[1] !== "object" ||
      entry[1] === null ||
      Array.isArray(entry[1])
    ) {
      throw auditErrors.unavailable(new Error("audit exact projection is invalid"))
    }
    const row = entry[1] as Record<string, unknown>
    const layout = descriptor as unknown as Record<string, unknown>
    if (
      row.id !== descriptor.id ||
      row.created_at !== descriptor.created_at ||
      row.actor_account_id !== descriptor.actor_account_id ||
      row.actor_employee_id !== descriptor.actor_employee_id
    ) {
      throw auditErrors.unavailable(new Error("audit exact projection identity changed"))
    }

    for (const column of columns) {
      const expectedType = layout[`${column}_type`]
      const expectedBytes = layout[`${column}_bytes`]
      const observedType = row[`${column}_type`]
      const value = row[`${column}_value`]
      if (observedType !== expectedType) {
        throw auditErrors.unavailable(new Error("audit exact projection storage changed"))
      }
      if (expectedType === "null") {
        if (expectedBytes !== null || value !== null) {
          throw auditErrors.unavailable(new Error("audit exact projection null layout changed"))
        }
      } else if (
        typeof expectedBytes !== "number" ||
        typeof value !== "string" ||
        value.length !== expectedBytes * 2 ||
        !UPPER_HEX.test(value)
      ) {
        throw auditErrors.unavailable(new Error("audit exact projection byte length changed"))
      }
    }
  }
}

function decodeTextProjection(
  row: Record<string, unknown>,
  columns: ReadonlyArray<string>,
): Record<string, string | null> {
  const decoded: Record<string, string | null> = {}
  for (const column of columns) {
    const storageType = row[`${column}_type`]
    const value = row[`${column}_value`]
    if (storageType === "null") {
      if (value !== null) {
        throw auditErrors.unavailable(new Error("audit null text projection changed"))
      }
      decoded[column] = null
      continue
    }
    if (storageType !== "text") {
      throw auditErrors.unavailable(new Error("audit text storage is invalid"))
    }
    decoded[column] = decodeHexText(value)
  }
  return decoded
}

function parseEncodedSummaryRows(
  results: ReadonlyArray<unknown>,
): ReadonlyArray<AuditSummaryDatabaseRow> {
  return results.map((result) => {
    if (typeof result !== "object" || result === null || Array.isArray(result)) {
      throw auditErrors.unavailable(new Error("audit summary projection is invalid"))
    }
    const row = result as Record<string, unknown>
    const decoded = decodeTextProjection(row, SUMMARY_TEXT_COLUMNS)
    const parsed = auditSummaryDatabaseRowSchema.safeParse({
      id: row.id,
      actor_account_id: row.actor_account_id,
      actor_employee_id: row.actor_employee_id,
      created_at: row.created_at,
      ...decoded,
    })
    if (!parsed.success) {
      throw auditErrors.unavailable(parsed.error)
    }
    return parsed.data
  })
}

function parseEncodedDetailRows(
  results: ReadonlyArray<unknown>,
): ReadonlyArray<AuditDetailDatabaseRow> {
  return results.map((result) => {
    if (typeof result !== "object" || result === null || Array.isArray(result)) {
      throw auditErrors.unavailable(new Error("audit detail projection is invalid"))
    }
    const row = result as Record<string, unknown>
    const decoded = decodeTextProjection(row, DETAIL_TEXT_COLUMNS)
    return auditRows.parseDetailRows([
      {
        id: row.id,
        actor_account_id: row.actor_account_id,
        actor_employee_id: row.actor_employee_id,
        created_at: row.created_at,
        ...decoded,
      },
    ])[0] as AuditDetailDatabaseRow
  })
}

function parseExactExportDescriptor(descriptor: AuditExportReadDescriptor): AuditDetailDatabaseRow {
  if (descriptor.exactHex === null) {
    throw auditErrors.unavailable(new Error("audit compact exact payload is missing"))
  }
  const projection: Record<string, unknown> = {
    id: descriptor.id,
    actor_account_id: descriptor.actorAccountId,
    actor_employee_id: descriptor.actorEmployeeId,
    created_at: descriptor.createdAt,
  }
  for (const entry of DETAIL_TEXT_COLUMNS.entries()) {
    const byteLength = descriptor.byteLengths[entry[0]]
    projection[`${entry[1]}_type`] = byteLength === null ? "null" : "text"
    projection[`${entry[1]}_value`] = descriptor.exactHex[entry[0]]
  }
  const parsed = parseEncodedDetailRows([projection])[0]
  if (parsed === undefined) {
    throw auditErrors.unavailable(new Error("audit compact detail row is missing"))
  }
  return parsed
}

function toSummary(row: AuditSummaryDatabaseRow): AuditEventSummary {
  return {
    eventId: row.event_id,
    requestId: row.request_id,
    actorAccountId: row.actor_account_id,
    actorEmployeeId: row.actor_employee_id,
    action: row.action,
    targetType: row.target_type,
    targetId: row.target_id,
    outcome: row.outcome,
    reasonCode: row.reason_code,
    clientName: row.client_name,
    createdAt: row.created_at,
  }
}

function toDetail(row: AuditDetailDatabaseRow): AuditEventDetail {
  return {
    ...toSummary(row),
    authorizationJson: row.authorization_json,
    beforeJson: row.before_json,
    afterJson: row.after_json,
    metadataJson: row.metadata_json,
    clientIp: row.client_ip,
  }
}

export const auditDecoding = Object.freeze({
  decodeHexInto,
  validateExactProjectionLayout,
  parseEncodedSummaryRows,
  parseEncodedDetailRows,
  parseExactExportDescriptor,
  toSummary,
  toDetail,
})
