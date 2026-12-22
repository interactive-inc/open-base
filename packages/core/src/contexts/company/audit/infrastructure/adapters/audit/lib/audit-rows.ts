import { z } from "zod"
import {
  zAccountId,
  type AccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import { zEmployeeId } from "@open-base/core/company/kernel/lib/workforce-id-validation"
import { CompanyAuditRecordValue } from "@open-base/core/company/audit/domain/values/company-audit-record.value"
import {
  SUMMARY_TEXT_COLUMNS,
  type SummaryTextColumn,
  DETAIL_TEXT_COLUMNS,
  type DetailTextColumn,
  EXPORT_CHUNK_SIZE,
  D1_MAX_HEX_SOURCE_BYTES,
  D1_MAX_RESULT_VALUE_BYTES,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-layout"
import { type EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { auditErrors } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-errors"

const validIsoEpochSchema = z
  .number()
  .int()
  .safe()
  .refine((value) => Number.isFinite(new Date(value * 1_000).getTime()))

const actorAccountIdSchema = zAccountId.nullable()
const actorEmployeeIdSchema = zEmployeeId.nullable()

export const auditSummaryDatabaseRowSchema = z.strictObject({
  id: z.number().int().safe(),
  event_id: z.string(),
  request_id: z.string(),
  actor_account_id: actorAccountIdSchema,
  actor_employee_id: actorEmployeeIdSchema,
  action: z.string(),
  target_type: z.string().nullable(),
  target_id: z.string().nullable(),
  outcome: CompanyAuditRecordValue.auditOutcomeSchema,
  reason_code: z.string().nullable(),
  client_name: CompanyAuditRecordValue.auditClientNameSchema,
  created_at: validIsoEpochSchema,
})

const auditDetailDatabaseRowSchema = auditSummaryDatabaseRowSchema.extend({
  authorization_json: z.string().nullable(),
  before_json: z.string().nullable(),
  after_json: z.string().nullable(),
  metadata_json: z.string().nullable(),
  client_ip: z.string().nullable(),
})

export type AuditSummaryDatabaseRow = z.infer<typeof auditSummaryDatabaseRowSchema>
export type AuditDetailDatabaseRow = z.infer<typeof auditDetailDatabaseRowSchema>

const auditSummaryDescriptorRowSchema = z.strictObject({
  id: z.number().int().safe(),
  created_at: validIsoEpochSchema,
  actor_account_id: actorAccountIdSchema,
  actor_employee_id: actorEmployeeIdSchema,
  wire_bytes: z.number().int().safe().nonnegative(),
  raw_bytes: z.number().int().safe().nonnegative(),
  max_text_bytes: z.number().int().safe().nonnegative(),
  storage_ok: z.number().int().min(0).max(1),
  snapshot_max_id: z.number().int().safe(),
  ...Object.fromEntries(
    SUMMARY_TEXT_COLUMNS.map((column) => [
      `${column}_bytes`,
      z.number().int().safe().nonnegative().nullable(),
    ]),
  ),
  ...Object.fromEntries(
    SUMMARY_TEXT_COLUMNS.map((column) => [`${column}_type`, z.enum(["text", "null"])]),
  ),
})

export type AuditSummaryDescriptorRow = z.infer<typeof auditSummaryDescriptorRowSchema> &
  Record<`${SummaryTextColumn}_bytes`, number | null> &
  Record<`${SummaryTextColumn}_type`, "text" | "null">

const auditExportDescriptorRowSchema = z.strictObject({
  id: z.number().int().safe(),
  created_at: validIsoEpochSchema,
  actor_account_id: actorAccountIdSchema,
  actor_employee_id: actorEmployeeIdSchema,
  raw_bytes: z.number().int().safe().nonnegative(),
  wire_bytes: z.number().int().safe().nonnegative(),
  max_text_bytes: z.number().int().safe().nonnegative(),
  storage_ok: z.number().int().min(0).max(1),
  ...Object.fromEntries(
    DETAIL_TEXT_COLUMNS.map((column) => [
      `${column}_bytes`,
      z.number().int().safe().nonnegative().nullable(),
    ]),
  ),
  ...Object.fromEntries(
    DETAIL_TEXT_COLUMNS.map((column) => [`${column}_type`, z.enum(["text", "null"])]),
  ),
})

export type AuditExportDescriptorRow = z.infer<typeof auditExportDescriptorRowSchema> &
  Record<`${DetailTextColumn}_bytes`, number | null> &
  Record<`${DetailTextColumn}_type`, "text" | "null">

export type AuditExportReadDescriptor = {
  ordinal: number
  id: number
  createdAt: number
  actorAccountId: AccountId | null
  actorEmployeeId: EmployeeId | null
  byteLengths: ReadonlyArray<number | null>
  exactHex: ReadonlyArray<string | null> | null
  rawBytes: number
}

export type AuditExportSegmentPlanItem = {
  planOrdinal: number
  descriptorOrdinal: number
  id: number
  createdAt: number
  actorAccountId: AccountId | null
  actorEmployeeId: EmployeeId | null
  columnIndex: number
  offset: number
  expectedBytes: number
  columnBytes: number
}

export const UPPER_HEX = /^(?:[0-9A-F]{2})*$/u
export const FATAL_UTF8_DECODER = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true })

function parseSummaryRows(results: ReadonlyArray<unknown>): ReadonlyArray<AuditSummaryDatabaseRow> {
  return results.map((row) => {
    const parsed = auditSummaryDatabaseRowSchema.safeParse(row)
    if (!parsed.success) {
      throw auditErrors.unavailable(parsed.error)
    }

    return parsed.data
  })
}

function parseDetailRows(results: ReadonlyArray<unknown>): ReadonlyArray<AuditDetailDatabaseRow> {
  return results.map((row) => {
    const parsed = auditDetailDatabaseRowSchema.safeParse(row)
    if (!parsed.success) {
      throw auditErrors.unavailable(parsed.error)
    }

    for (const json of [
      parsed.data.authorization_json,
      parsed.data.before_json,
      parsed.data.after_json,
      parsed.data.metadata_json,
    ]) {
      if (json === null) {
        continue
      }
      try {
        JSON.parse(json)
      } catch (error) {
        throw auditErrors.unavailable(error)
      }
    }

    return parsed.data
  })
}

function parseSummaryDescriptorRows(
  results: ReadonlyArray<unknown>,
): ReadonlyArray<AuditSummaryDescriptorRow> {
  return results.map((row) => {
    const parsed = auditSummaryDescriptorRowSchema.safeParse(row)
    if (!parsed.success) {
      throw auditErrors.unavailable(parsed.error)
    }
    if (parsed.data.storage_ok !== 1) {
      throw auditErrors.unavailable(new Error("audit summary storage class is invalid"))
    }
    const typed = parsed.data as typeof parsed.data &
      Record<`${SummaryTextColumn}_bytes`, number | null> &
      Record<`${SummaryTextColumn}_type`, "text" | "null">
    for (const column of SUMMARY_TEXT_COLUMNS) {
      if ((typed[`${column}_type`] === "null") !== (typed[`${column}_bytes`] === null)) {
        throw auditErrors.unavailable(new Error("audit summary text layout is inconsistent"))
      }
    }
    const byteLengths = SUMMARY_TEXT_COLUMNS.map((column) => typed[`${column}_bytes`] ?? 0)
    if (
      byteLengths.reduce((total, bytes) => total + bytes, 0) !== typed.raw_bytes ||
      Math.max(...byteLengths) !== typed.max_text_bytes
    ) {
      throw auditErrors.unavailable(new Error("audit summary text sizes are inconsistent"))
    }

    return parsed.data as AuditSummaryDescriptorRow
  })
}

function parseExportDescriptorRows(
  results: ReadonlyArray<unknown>,
): ReadonlyArray<AuditExportDescriptorRow> {
  return results.map((row) => {
    const parsed = auditExportDescriptorRowSchema.safeParse(row)
    if (!parsed.success) {
      throw auditErrors.unavailable(parsed.error)
    }
    if (parsed.data.storage_ok !== 1) {
      throw auditErrors.unavailable(new Error("audit detail storage class is invalid"))
    }
    const typed = parsed.data as typeof parsed.data &
      Record<`${DetailTextColumn}_bytes`, number | null> &
      Record<`${DetailTextColumn}_type`, "text" | "null">
    for (const column of DETAIL_TEXT_COLUMNS) {
      if ((typed[`${column}_type`] === "null") !== (typed[`${column}_bytes`] === null)) {
        throw auditErrors.unavailable(new Error("audit detail text layout is inconsistent"))
      }
    }
    const byteLengths = DETAIL_TEXT_COLUMNS.map((column) => typed[`${column}_bytes`] ?? 0)
    const expectedRawBytes =
      byteLengths.reduce((total, bytes) => total + bytes, 0) +
      (typed.actor_account_id === null ? 0 : String(typed.actor_account_id).length) +
      (typed.actor_employee_id === null ? 0 : String(typed.actor_employee_id).length) +
      String(typed.created_at).length
    if (expectedRawBytes !== typed.raw_bytes || Math.max(...byteLengths) !== typed.max_text_bytes) {
      throw auditErrors.unavailable(new Error("audit detail text sizes are inconsistent"))
    }

    return parsed.data as AuditExportDescriptorRow
  })
}

function parseExportReadRows(
  results: ReadonlyArray<unknown>,
): ReadonlyArray<AuditExportReadDescriptor> {
  const descriptors: AuditExportReadDescriptor[] = []
  const ids = new Set<number>()

  for (const entry of results.entries()) {
    if (!Array.isArray(entry[1]) || entry[1].length !== 6 + DETAIL_TEXT_COLUMNS.length * 2) {
      throw auditErrors.unavailable(new Error("audit compact export projection is invalid"))
    }

    const base = z
      .tuple([
        z.number().int().min(1).max(EXPORT_CHUNK_SIZE),
        z.number().int().safe(),
        validIsoEpochSchema,
        actorAccountIdSchema,
        actorEmployeeIdSchema,
        z.number().int().min(0).max(1),
      ])
      .safeParse(entry[1].slice(0, 6))
    if (!base.success || base.data[0] !== entry[0] + 1) {
      throw auditErrors.unavailable(new Error("audit compact export order is invalid"))
    }

    const ordinal = base.data[0]
    const id = base.data[1]
    const createdAt = base.data[2]
    const actorAccountId = base.data[3]
    const actorEmployeeId = base.data[4]
    const exactFlag = base.data[5]
    if (ids.has(id)) {
      throw auditErrors.unavailable(new Error("audit compact export id is duplicated"))
    }
    ids.add(id)

    const byteLengths = entry[1].slice(6, 6 + DETAIL_TEXT_COLUMNS.length).map((value) => {
      if (typeof value !== "number" || !Number.isSafeInteger(value) || value < -1) {
        throw auditErrors.unavailable(new Error("audit compact export text layout is invalid"))
      }
      return value === -1 ? null : value
    })
    const exactValues = entry[1].slice(6 + DETAIL_TEXT_COLUMNS.length)
    const isExact = exactFlag === 1

    for (const entry of byteLengths.entries()) {
      const value = exactValues[entry[0]]
      if (!isExact) {
        if (value !== null) {
          throw auditErrors.unavailable(new Error("audit segmented export leaked an exact value"))
        }
        continue
      }
      if (entry[1] === null) {
        if (value !== null) {
          throw auditErrors.unavailable(new Error("audit compact null text changed"))
        }
        continue
      }
      if (
        entry[1] > D1_MAX_HEX_SOURCE_BYTES ||
        typeof value !== "string" ||
        value.length !== entry[1] * 2 ||
        !UPPER_HEX.test(value)
      ) {
        throw auditErrors.unavailable(new Error("audit compact export hex is invalid"))
      }
    }

    // Compact rows contain only ASCII numbers, nulls and uppercase HEX, so string length is bytes.
    if (isExact && JSON.stringify(entry[1]).length >= D1_MAX_RESULT_VALUE_BYTES) {
      throw auditErrors.unavailable(
        new Error("audit compact export row exceeds the D1 result limit"),
      )
    }

    const rawBytes =
      byteLengths.reduce<number>((total, byteLength) => total + (byteLength ?? 0), 0) +
      (actorAccountId === null ? 0 : String(actorAccountId).length) +
      (actorEmployeeId === null ? 0 : String(actorEmployeeId).length) +
      String(createdAt).length

    descriptors.push({
      ordinal,
      id,
      createdAt,
      actorAccountId,
      actorEmployeeId,
      byteLengths,
      exactHex: isExact ? (exactValues as ReadonlyArray<string | null>) : null,
      rawBytes,
    })
  }

  for (let index = 1; index < descriptors.length; index += 1) {
    const previous = descriptors[index - 1] as AuditExportReadDescriptor
    const current = descriptors[index] as AuditExportReadDescriptor
    if (
      current.createdAt > previous.createdAt ||
      (current.createdAt === previous.createdAt && current.id >= previous.id)
    ) {
      throw auditErrors.unavailable(new Error("audit compact export rows are not strictly ordered"))
    }
  }

  return descriptors
}

export const auditRows = Object.freeze({
  parseSummaryRows,
  parseDetailRows,
  parseSummaryDescriptorRows,
  parseExportDescriptorRows,
  parseExportReadRows,
})
