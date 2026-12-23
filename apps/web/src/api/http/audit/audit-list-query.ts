import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { AuditCursorValue } from "@open-base/core/company/audit/domain/values/audit-cursor.value"
import { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import { parseExactSecond } from "@/api/http/audit/parse-exact-second"
import { ValidationError } from "@open-base/core/lib/errors"
import { z } from "zod"

const outcomeSchema = z.enum(["succeeded", "denied", "failed"])

type Props = {
  limit: number
  cursor: string | null
  filters: AuditEventFiltersValue
}

const LIMIT_PATTERN = /^(?:[1-9]|[1-9][0-9]|100)$/u
const LIST_QUERY_KEYS = new Set([
  "actor_account_id",
  "action",
  "target_type",
  "target_id",
  "outcome",
  "from",
  "to",
  "limit",
  "cursor",
])

function invalidQuery(cause?: unknown): ValidationError {
  return new ValidationError("audit query is invalid", "audit_invalid_query", { cause })
}

function optionalBoundedString(
  values: ReadonlyMap<string, string>,
  key: string,
  maximum: number,
  allowEmpty: boolean,
): string | undefined {
  const value = values.get(key)
  if (value === undefined) {
    return undefined
  }
  if ((!allowEmpty && value.length === 0) || value.length > maximum) {
    throw new Error(`${key} is outside its length bound`)
  }
  return value
}

/**
 * 監査一覧の厳格な URL クエリ。重複・未知キー・非正準値を弾いた正準表現を保持する
 */
export class AuditListQuery {
  constructor(private readonly props: Props) {
    Object.freeze(this)
  }

  get limit(): number {
    return this.props.limit
  }

  get cursor(): string | null {
    return this.props.cursor
  }

  get filters(): AuditEventFiltersValue {
    return this.props.filters
  }

  /** Parses one strict list URL without collapsing duplicate or decoded query names. */
  static parse(input: string): AuditListQuery {
    try {
      const url = new URL(input)
      const values = new Map<string, string>()

      for (const [key, value] of url.searchParams) {
        if (!LIST_QUERY_KEYS.has(key) || values.has(key)) {
          throw new Error("audit query contains an unknown or repeated key")
        }

        values.set(key, value)
      }

      const actorAccountId = values.get("actor_account_id")
      const outcome = values.get("outcome")
      const from = values.get("from")
      const to = values.get("to")

      const filters = AuditEventFiltersValue.create({
        actorAccountId:
          actorAccountId === undefined
            ? undefined
            : new AccountIdValue({ value: actorAccountId }).value,
        action: optionalBoundedString(values, "action", 200, false),
        targetType: optionalBoundedString(values, "target_type", 200, false),
        targetId: optionalBoundedString(values, "target_id", 512, true),
        outcome: outcome === undefined ? undefined : outcomeSchema.parse(outcome),
        fromEpoch: from === undefined ? undefined : parseExactSecond(from),
        toEpoch: to === undefined ? undefined : parseExactSecond(to),
      })

      if (
        filters.fromEpoch !== undefined &&
        filters.toEpoch !== undefined &&
        filters.fromEpoch >= filters.toEpoch
      ) {
        throw new Error("audit range is empty or reversed")
      }

      const rawLimit = values.get("limit")

      if (rawLimit !== undefined && !LIMIT_PATTERN.test(rawLimit)) {
        throw new Error("audit limit is not canonical")
      }

      const limit = rawLimit === undefined ? 50 : Number(rawLimit)
      const cursor = values.get("cursor")

      if (cursor !== undefined && cursor.length > AuditCursorValue.maxLength) {
        throw new Error("audit cursor is outside its length bound")
      }

      return new AuditListQuery({ limit, cursor: cursor ?? null, filters })
    } catch (error) {
      throw invalidQuery(error)
    }
  }
}
