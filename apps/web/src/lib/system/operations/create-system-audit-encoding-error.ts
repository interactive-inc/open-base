import { SystemAuditJsonError } from "@/contexts/system/audit/domain/errors"

export function createSystemAuditEncodingError() {
  return new SystemAuditJsonError("invalid_json")
}
