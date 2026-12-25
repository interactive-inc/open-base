import { DomainError } from "@open-base/core/lib/errors"

export class SystemWorkItemError extends DomainError {
  constructor(
    readonly kind:
      | "invalid"
      | "too_large"
      | "conflict"
      | "forbidden"
      | "not_found"
      | "unavailable"
      | "approved"
      | "referenced",
    cause?: unknown,
  ) {
    super(`work_item_${kind}`, { cause })
    this.name = "SystemWorkItemError"
    Object.freeze(this)
  }
}
