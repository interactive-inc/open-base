import { DomainError } from "@open-base/core/lib/errors"

export class PreservedRecordDisclosureDeniedError extends DomainError {
  constructor() {
    super("preserved record disclosure is not permitted")
  }
}
