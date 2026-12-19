import { SystemAuditJsonError } from "@open-base/core/system/audit/domain/errors"

export function createSystemAuditEncodingError() {
  return new SystemAuditJsonError("invalid_json")
}
