import { StableSystemAuditJsonValue } from "@/contexts/system/audit/domain/values/audit/stable-system-audit-json.value"
import type { SystemAuditJsonValue } from "@/contexts/system/audit/domain/definitions/audit/system-audit-json-value.definition"

export function serializeSystemAuditMetadata(
  input: Readonly<Record<string, SystemAuditJsonValue>> | null,
) {
  return StableSystemAuditJsonValue.create(input)
}
