import {
  type AuditEventRecord,
  type AuditEventSummary,
  type AuditEventDetail,
} from "@open-base/core/company/audit/domain/values/company-audit-event.value"
import { z } from "zod"
import {
  zAccountId,
  type AccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  CompanyAuditRecordValue,
  type AuditOutcome,
} from "@open-base/core/company/audit/domain/values/company-audit-record.value"
import {
  SEARCH_MAX_LIMIT,
  AUDIT_EVENT_SOURCE_SQL,
  DETAIL_DESCRIPTOR_LAYOUT_COLUMNS,
  DETAIL_RAW_BYTES_SQL,
  DETAIL_WIRE_BYTES_SQL,
  DETAIL_MAX_TEXT_BYTES_SQL,
  DETAIL_STORAGE_OK_SQL,
  EXPORT_MAX_ROWS,
  EXPORT_CHUNK_SIZE,
  EXPORT_DETAIL_WIRE_CHUNK_BYTES,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-layout"
import {
  type AuditCursorAnchor,
  type AuditCursorPosition,
  auditCursor,
} from "@open-base/core/company/audit/lib/audit-cursor"
import { auditErrors } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-errors"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import {
  type AuditSummaryDatabaseRow,
  type AuditExportReadDescriptor,
  auditRows,
} from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-rows"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { companyAuditEventAppends } from "@open-base/core/database/schema/company/audit/audit-appends"
import {
  auditBatchDecisions,
  auditLogs,
  auditEventEmployeeContexts,
} from "@open-base/core/database/schema/company/audit/audit"
import { abortWhenPreviousStatementChangedNoRows } from "@open-base/core/lib/database/abort-when-previous-statement-changed-no-rows"
import { auditStatements } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-statements"
import { AuditRowLoaderAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit/audit-row-loader.adapter"
import { auditDecoding } from "@open-base/core/company/audit/infrastructure/adapters/audit/lib/audit-decoding"
import { AuditCsvByteCounter } from "@open-base/core/company/audit/domain/services/audit-csv-byte-counter.service"

type AuditDecisionCase<TDecision extends string> = Readonly<{
  decision: TDecision
  record: AuditEventRecord
}>

type AuditDecisionAppendFragment<TDecision extends string> = Readonly<{
  decisionId: string
  decisions: readonly TDecision[]
  statements: readonly [D1PreparedStatement, ...D1PreparedStatement[]]
}>

const auditFiltersSchema = z.strictObject({
  actorAccountId: zAccountId.optional(),
  action: z.string().optional(),
  targetType: z.string().optional(),
  targetId: z.string().optional(),
  outcome: CompanyAuditRecordValue.auditOutcomeSchema.optional(),
  fromEpoch: z.number().int().safe().optional(),
  toEpoch: z.number().int().safe().optional(),
})

const auditSearchQuerySchema = z.strictObject({
  limit: z.number().int().min(1).max(SEARCH_MAX_LIMIT),
  cursor: z.string().nullable(),
  filters: auditFiltersSchema,
})

const auditExportQuerySchema = z.strictObject({ filters: auditFiltersSchema })

export type AuditEventFilters = {
  actorAccountId?: AccountId
  action?: string
  targetType?: string
  targetId?: string
  outcome?: AuditOutcome
  fromEpoch?: number
  toEpoch?: number
}

type AuditEventSearchQuery = {
  limit: number
  cursor: string | null
  filters: AuditEventFilters
}

type AuditEventExportQuery = { filters: AuditEventFilters }

export type AuditEventPage = {
  items: ReadonlyArray<AuditEventSummary>
  nextCursor: string | null
  previousCursor: string | null
}

export type KeysetPosition = {
  direction: "next" | "previous"
  createdAt: number
  id: number
}

type PageRange = {
  first: AuditCursorAnchor
  last: AuditCursorAnchor
  hasPrevious: boolean
  hasNext: boolean
}

function parseQuery<T>(schema: z.ZodType<T>, value: unknown): T {
  try {
    const parsed = schema.safeParse(value)
    if (!parsed.success) {
      throw auditErrors.invalidQuery(parsed.error)
    }

    return parsed.data
  } catch (error) {
    if (error instanceof CompanyValidationError) {
      throw error
    }
    throw auditErrors.invalidQuery(error)
  }
}

function anchorOf(row: Pick<AuditSummaryDatabaseRow, "created_at" | "id">): AuditCursorAnchor {
  return [row.created_at, row.id]
}

function pageRange(
  rows: ReadonlyArray<Pick<AuditSummaryDatabaseRow, "created_at" | "id">>,
  hasPrevious: boolean,
  hasNext: boolean,
): PageRange {
  const first = rows.at(0)
  const last = rows.at(-1)
  if (first === undefined || last === undefined) {
    throw auditErrors.unavailable(new Error("audit page range is empty"))
  }

  return { first: anchorOf(first), last: anchorOf(last), hasPrevious, hasNext }
}

function cursorForRange(
  direction: AuditCursorPosition["direction"],
  snapshotMaxId: number,
  limit: number,
  filterFingerprint: string,
  source: PageRange,
  target: PageRange | null = null,
): string {
  return auditCursor.encodeAuditCursor({
    version: 2,
    direction,
    snapshotMaxId,
    limit,
    filterFingerprint,
    sourceFirst: source.first,
    sourceLast: source.last,
    sourceHasPrevious: source.hasPrevious,
    sourceHasNext: source.hasNext,
    targetFirst: target?.first ?? null,
    targetLast: target?.last ?? null,
    targetHasPrevious: target?.hasPrevious ?? null,
    targetHasNext: target?.hasNext ?? null,
  })
}

function rangeFromCursor(cursor: AuditCursorPosition, target: boolean): PageRange {
  if (target) {
    if (
      cursor.targetFirst === null ||
      cursor.targetLast === null ||
      cursor.targetHasPrevious === null ||
      cursor.targetHasNext === null
    ) {
      throw auditErrors.invalidCursorBinding()
    }
    return {
      first: cursor.targetFirst,
      last: cursor.targetLast,
      hasPrevious: cursor.targetHasPrevious,
      hasNext: cursor.targetHasNext,
    }
  }

  return {
    first: cursor.sourceFirst,
    last: cursor.sourceLast,
    hasPrevious: cursor.sourceHasPrevious,
    hasNext: cursor.sourceHasNext,
  }
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "")
}

async function auditFilterFingerprint(filters: AuditEventFilters): Promise<string> {
  const canonical = JSON.stringify({
    actorAccountId: filters.actorAccountId ?? null,
    action: filters.action ?? null,
    targetType: filters.targetType ?? null,
    targetId: filters.targetId ?? null,
    outcome: filters.outcome ?? null,
    fromEpoch: filters.fromEpoch ?? null,
    toEpoch: filters.toEpoch ?? null,
  })
  const digest = new Uint8Array(
    await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`open-base:audit:cursor-filters:v2\0${canonical}`),
    ),
  )
  return bytesToBase64Url(digest.slice(0, 16))
}

export class AuditEventAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  private prepareInsert(record: AuditEventRecord): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyAuditEventAppends}
         (event_id, request_id, actor_account_id, actor_employee_id, action,
          target_type, target_id, outcome, reason_code, authorization_json,
          before_json, after_json, metadata_json, client_ip, client_name, created_at)
       VALUES (${record.eventId}, ${record.requestId}, ${record.actorAccountId}, ${record.actorEmployeeId}, ${record.action}, ${record.targetType}, ${record.targetId}, ${record.outcome}, ${record.reasonCode}, ${record.authorizationJson}, ${record.beforeJson}, ${record.afterJson}, ${record.metadataJson}, ${record.clientIp}, ${record.clientName}, ${record.createdAt})`,
    )
  }

  private prepareConditionalInsert<TDecision extends string>(
    decisionId: string,
    decisionCase: AuditDecisionCase<TDecision>,
  ): D1PreparedStatement {
    const record = decisionCase.record

    return toD1Statement(
      this.c.env.DB,
      sql`INSERT INTO ${companyAuditEventAppends}
         (event_id, request_id, actor_account_id, actor_employee_id, action,
          target_type, target_id, outcome, reason_code, authorization_json,
          before_json, after_json, metadata_json, client_ip, client_name, created_at)
       SELECT ${record.eventId}, ${record.requestId}, ${record.actorAccountId}, ${record.actorEmployeeId}, ${record.action}, ${record.targetType}, ${record.targetId}, ${record.outcome}, ${record.reasonCode}, ${record.authorizationJson}, ${record.beforeJson}, ${record.afterJson}, ${record.metadataJson}, ${record.clientIp}, ${record.clientName}, ${record.createdAt}
       FROM ${auditBatchDecisions}
       WHERE decision_id = ${decisionId} AND decision_value = ${decisionCase.decision}`,
    )
  }

  prepareExclusiveAppend<TDecision extends string>(props: {
    decisionId: string
    cases: readonly [
      AuditDecisionCase<TDecision>,
      AuditDecisionCase<TDecision>,
      ...AuditDecisionCase<TDecision>[],
    ]
  }): AuditDecisionAppendFragment<TDecision> {
    const invalid = (cause?: unknown) =>
      new CompanyValidationError(
        "audit decision fragment is invalid",
        "audit_invalid_decision_fragment",
        cause === undefined ? undefined : { cause },
      )

    const decisionIdResult = z.string().uuid().safeParse(props.decisionId)

    if (!decisionIdResult.success) {
      throw invalid(decisionIdResult.error)
    }

    if (!Array.isArray(props.cases) || props.cases.length < 2 || props.cases.length > 8) {
      throw invalid()
    }

    const encoder = new TextEncoder()
    const decisions: TDecision[] = []
    const eventIds: string[] = []

    for (const decisionCase of props.cases) {
      if (
        typeof decisionCase.decision !== "string" ||
        encoder.encode(decisionCase.decision).byteLength < 1 ||
        encoder.encode(decisionCase.decision).byteLength > 64 ||
        typeof decisionCase.record?.eventId !== "string"
      ) {
        throw invalid()
      }

      decisions.push(decisionCase.decision)
      eventIds.push(decisionCase.record.eventId)
    }

    if (
      new Set(decisions).size !== decisions.length ||
      new Set(eventIds).size !== eventIds.length
    ) {
      throw invalid()
    }

    const invariant = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN
         (SELECT COUNT(*)
            FROM ${auditBatchDecisions}
           WHERE decision_id = ${props.decisionId}
             AND decision_value IN (${sql.join(
               decisions.map((decision) => sql`${decision}`),
               sql`, `,
             )})) = 1
         AND
         (SELECT COUNT(*)
            FROM ${AUDIT_EVENT_SOURCE_SQL}
           WHERE event_id IN (${sql.join(
             eventIds.map((eventId) => sql`${eventId}`),
             sql`, `,
           )})) = 1
       THEN 1 ELSE json_extract('', '$') END AS ok`,
    )

    const deleteMarker = toD1Statement(
      this.c.env.DB,
      sql`DELETE FROM ${auditBatchDecisions} WHERE decision_id = ${props.decisionId}`,
    )

    const firstCase = props.cases[0]
    const remainingCases = props.cases.slice(1)

    const statements: [D1PreparedStatement, ...D1PreparedStatement[]] = [
      this.prepareConditionalInsert(props.decisionId, firstCase),
      ...remainingCases.map((decisionCase) =>
        this.prepareConditionalInsert(props.decisionId, decisionCase),
      ),
      invariant,
      deleteMarker,
      abortWhenPreviousStatementChangedNoRows(this.c.env.DB),
    ]

    return Object.freeze({
      decisionId: props.decisionId,
      decisions: Object.freeze(decisions),
      statements: Object.freeze(statements),
    })
  }

  /** Returns the Company dispatch and its persisted base/context invariant as one batch fragment. */
  prepareAppend(record: AuditEventRecord): readonly [D1PreparedStatement, D1PreparedStatement] {
    const invariant = toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN
         EXISTS (SELECT 1 FROM ${auditLogs} WHERE event_id = ${record.eventId})
         AND NOT EXISTS (SELECT 1 FROM ${companyAuditEventAppends} WHERE event_id = ${record.eventId})
         AND (
           (${record.actorEmployeeId} IS NULL AND NOT EXISTS (
             SELECT 1
             FROM ${auditEventEmployeeContexts} employee_context
             JOIN ${auditLogs} event ON event.id = employee_context.audit_event_id
             WHERE event.event_id = ${record.eventId}
           ))
           OR EXISTS (
             SELECT 1
             FROM ${auditEventEmployeeContexts} employee_context
             JOIN ${auditLogs} event ON event.id = employee_context.audit_event_id
             WHERE event.event_id = ${record.eventId} AND employee_context.employee_id = ${record.actorEmployeeId}
           )
         )
       THEN 1 ELSE json_extract('', '$') END AS ok`,
    )

    return Object.freeze([this.prepareInsert(record), invariant] as const)
  }

  async append(record: AuditEventRecord): Promise<void> {
    try {
      const results = await this.c.env.DB.batch([...this.prepareAppend(record)])

      if (results.length !== 2 || results.some((result) => !result.success)) {
        throw new Error("audit append did not succeed")
      }
    } catch (error) {
      return auditErrors.rethrowRepositoryError(error)
    }
  }

  async search(query: AuditEventSearchQuery): Promise<AuditEventPage> {
    const parsed = parseQuery(auditSearchQuerySchema, query)
    const cursor = parsed.cursor === null ? null : auditCursor.decodeAuditCursor(parsed.cursor)

    try {
      const filterFingerprint = await auditFilterFingerprint(parsed.filters)

      if (
        cursor !== null &&
        (cursor.limit !== parsed.limit || cursor.filterFingerprint !== filterFingerprint)
      ) {
        throw auditErrors.invalidCursorBinding()
      }

      const parts = auditStatements.filterSql(parsed.filters)
      const isExactRestore = cursor?.targetFirst !== null && cursor?.targetFirst !== undefined

      if (cursor !== null) {
        auditStatements.addSnapshotClause(parts, cursor.snapshotMaxId)

        if (isExactRestore) {
          const target = rangeFromCursor(cursor, true)

          auditStatements.addInclusiveRangeClause(parts, target.first, target.last)
        } else {
          const source = rangeFromCursor(cursor, false)
          const boundary = cursor.direction === "next" ? source.last : source.first

          auditStatements.addCursorClause(parts, {
            direction: cursor.direction,
            createdAt: boundary[0],
            id: boundary[1],
          })
        }
      }

      const ascending = !isExactRestore && cursor?.direction === "previous"

      const descriptorStatement = auditStatements.summaryDescriptorSql(
        parts,
        ascending,
        parsed.limit + 1,
        cursor?.snapshotMaxId ?? null,
      )

      const descriptorResult = await toD1Statement(this.c.env.DB, descriptorStatement).all()

      if (!descriptorResult.success) {
        throw new Error("audit summary descriptor query did not succeed")
      }

      const descriptors = auditRows.parseSummaryDescriptorRows(descriptorResult.results)
      const snapshotMaxId = cursor?.snapshotMaxId ?? descriptors[0]?.snapshot_max_id

      if (
        snapshotMaxId === undefined ||
        descriptors.some((descriptor) => descriptor.snapshot_max_id !== snapshotMaxId)
      ) {
        if (descriptors.length === 0) {
          return { items: [], nextCursor: null, previousCursor: null }
        }

        throw new Error("audit snapshot changed during read")
      }

      const admitted = auditStatements.admitSummaryDescriptors(descriptors, parsed.limit)

      if (admitted.length === 0) {
        return { items: [], nextCursor: null, previousCursor: null }
      }

      if (isExactRestore) {
        const target = rangeFromCursor(cursor as AuditCursorPosition, true)
        const first = descriptors.at(0)
        const last = descriptors.at(-1)

        if (
          descriptors.length > parsed.limit ||
          admitted.length !== descriptors.length ||
          first?.created_at !== target.first[0] ||
          first.id !== target.first[1] ||
          last?.created_at !== target.last[0] ||
          last.id !== target.last[1]
        ) {
          throw auditErrors.invalidCursorBinding()
        }
      }

      const queried = await new AuditRowLoaderAdapter(this.c).loadExactSummaries(
        admitted,
        ascending,
      )

      const hasMore = !isExactRestore && descriptors.length > admitted.length
      const pageRows = ascending ? [...queried].reverse() : queried
      const first = pageRows.at(0)
      const last = pageRows.at(-1)

      if (first === undefined || last === undefined) {
        return { items: [], nextCursor: null, previousCursor: null }
      }

      let current: PageRange

      if (isExactRestore && cursor !== null) {
        current = rangeFromCursor(cursor, true)
      } else if (cursor?.direction === "next") {
        current = pageRange(pageRows, true, hasMore)
      } else if (cursor?.direction === "previous") {
        current = pageRange(pageRows, hasMore, true)
      } else {
        current = pageRange(pageRows, false, hasMore)
      }

      let nextCursor: string | null = null
      let previousCursor: string | null = null

      if (isExactRestore && cursor !== null) {
        const source = rangeFromCursor(cursor, false)

        if (cursor.direction === "next") {
          previousCursor = cursorForRange(
            "previous",
            snapshotMaxId,
            parsed.limit,
            filterFingerprint,
            current,
            source,
          )

          if (current.hasNext) {
            nextCursor = cursorForRange(
              "next",
              snapshotMaxId,
              parsed.limit,
              filterFingerprint,
              current,
            )
          }
        } else {
          nextCursor = cursorForRange(
            "next",
            snapshotMaxId,
            parsed.limit,
            filterFingerprint,
            current,
            source,
          )

          if (current.hasPrevious) {
            previousCursor = cursorForRange(
              "previous",
              snapshotMaxId,
              parsed.limit,
              filterFingerprint,
              current,
            )
          }
        }
      } else {
        if (current.hasNext) {
          nextCursor = cursorForRange(
            "next",
            snapshotMaxId,
            parsed.limit,
            filterFingerprint,
            current,
            cursor?.direction === "previous" ? rangeFromCursor(cursor, false) : null,
          )
        }

        if (current.hasPrevious) {
          previousCursor = cursorForRange(
            "previous",
            snapshotMaxId,
            parsed.limit,
            filterFingerprint,
            current,
            cursor?.direction === "next" ? rangeFromCursor(cursor, false) : null,
          )
        }
      }

      return { items: pageRows.map(auditDecoding.toSummary), nextCursor, previousCursor }
    } catch (error) {
      return auditErrors.rethrowRepositoryError(error)
    }
  }

  async findByEventId(eventId: string): Promise<AuditEventDetail | null> {
    try {
      const result = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, created_at, ${sql.raw(DETAIL_DESCRIPTOR_LAYOUT_COLUMNS)},
                (${sql.raw(DETAIL_RAW_BYTES_SQL)}) AS raw_bytes,
                (${sql.raw(DETAIL_WIRE_BYTES_SQL)}) AS wire_bytes,
                (${sql.raw(DETAIL_MAX_TEXT_BYTES_SQL)}) AS max_text_bytes,
                (${sql.raw(DETAIL_STORAGE_OK_SQL)}) AS storage_ok
         FROM ${AUDIT_EVENT_SOURCE_SQL} WHERE event_id = ${eventId} LIMIT 1`,
      ).all()

      if (!result.success) {
        throw new Error("audit detail query did not succeed")
      }

      const descriptor = auditRows.parseExportDescriptorRows(result.results).at(0)

      if (descriptor === undefined) {
        return null
      }

      const row = (await new AuditRowLoaderAdapter(this.c).loadDescriptorDetails([descriptor]))[0]

      if (row === undefined) {
        throw new Error("audit detail row is missing")
      }

      return auditDecoding.toDetail(row)
    } catch (error) {
      return auditErrors.rethrowRepositoryError(error)
    }
  }

  async export(query: AuditEventExportQuery): Promise<ReadonlyArray<AuditEventDetail>> {
    const parsed = parseQuery(auditExportQuerySchema, query)

    try {
      const exported: Array<AuditEventDetail | undefined> = []
      const segmentedDescriptors: AuditExportReadDescriptor[] = []
      const segmentedSlots: number[] = []
      const sizeGuard = new AuditCsvByteCounter()
      let position: KeysetPosition | null = null
      let cumulativeRawBytes = 0
      let previous: Pick<AuditExportReadDescriptor, "createdAt" | "id"> | undefined

      while (true) {
        const remainingRows = EXPORT_MAX_ROWS - exported.length
        const parts = auditStatements.filterSql(parsed.filters)

        if (position !== null) {
          auditStatements.addCursorClause(parts, position)
        }

        const descriptorStatement = auditStatements.exportDescriptorSql(
          parts,
          Math.min(EXPORT_CHUNK_SIZE, remainingRows + 1),
          EXPORT_DETAIL_WIRE_CHUNK_BYTES,
        )

        const raw = (await toD1Statement(
          this.c.env.DB,
          descriptorStatement,
        ).raw()) as ReadonlyArray<unknown>

        const page = auditRows.parseExportReadRows(raw)

        if (page.length === 0) {
          break
        }

        if (page.length > remainingRows) {
          throw auditErrors.exportTooLarge()
        }

        const first = page[0]

        if (
          previous !== undefined &&
          first !== undefined &&
          (first.createdAt > previous.createdAt ||
            (first.createdAt === previous.createdAt && first.id >= previous.id))
        ) {
          throw new Error("audit export pages are not strictly ordered")
        }

        for (const descriptor of page) {
          cumulativeRawBytes += descriptor.rawBytes

          if (cumulativeRawBytes > sizeGuard.remainingBytes) {
            throw auditErrors.exportTooLarge()
          }

          const slot = exported.length

          if (descriptor.exactHex === null) {
            segmentedDescriptors.push(descriptor)
            segmentedSlots.push(slot)
            exported.push(undefined)
          } else {
            exported.push(
              auditDecoding.toDetail(auditDecoding.parseExactExportDescriptor(descriptor)),
            )
          }

          previous = descriptor
        }

        const last = page.at(-1)

        if (last === undefined) {
          break
        }

        position = { direction: "next", createdAt: last.createdAt, id: last.id }
      }

      const segmentedRows = await new AuditRowLoaderAdapter(this.c).loadSegmentedExportDetails(
        segmentedDescriptors,
      )

      for (const entry of segmentedRows.entries()) {
        const slot = segmentedSlots[entry[0]]

        if (slot === undefined || exported[slot] !== undefined) {
          throw new Error("audit segmented export slot is invalid")
        }

        exported[slot] = auditDecoding.toDetail(entry[1])
      }

      if (exported.some((detail) => detail === undefined)) {
        throw new Error("audit export result is incomplete")
      }

      for (const detail of exported) {
        sizeGuard.add(detail as AuditEventDetail)
      }

      return exported as AuditEventDetail[]
    } catch (error) {
      return auditErrors.rethrowRepositoryError(error)
    }
  }
}
