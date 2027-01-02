import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import type { AuditEventFiltersValue } from "@open-base/core/company/audit/domain/values/audit-event-filters.value"
import { CanonicalSystemJsonValue } from "@open-base/core/approval/workflow/domain/values/canonical-system-json.value"
import { auditUnavailable } from "@/api/http/audit/audit-unavailable"

const FILTER_HASH_PREFIX = "open-base:audit:filters:v1\0"

/** Hashes only normalized filter values, excluding cursor, limit and raw input spellings. */
export async function hashAuditFilters(filters: AuditEventFiltersValue): Promise<string> {
  try {
    const normalized = {
      actor_account_id: filters.actorAccountId ?? null,
      action: filters.action ?? null,
      target_type: filters.targetType ?? null,
      target_id: filters.targetId ?? null,
      outcome: filters.outcome ?? null,
      from_epoch: filters.fromEpoch ?? null,
      to_epoch: filters.toEpoch ?? null,
    }
    const canonical = CanonicalSystemJsonValue.create(normalized)
    if (canonical instanceof Error) {
      throw canonical
    }
    return await toSha256Hex(`${FILTER_HASH_PREFIX}${canonical.toString()}`)
  } catch (error) {
    throw auditUnavailable(error)
  }
}
