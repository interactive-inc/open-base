import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/audit/stable-system-audit-json.value"

export function createSystemAuditJson(
  ...input: Parameters<typeof StableSystemAuditJsonValue.create>
) {
  return StableSystemAuditJsonValue.create(...input)
}
