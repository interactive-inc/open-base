import { DomainError } from "@open-base/core/lib/errors"

export type InvalidSystemIntegrationReason =
  | "duplicate_item"
  | "invalid_shape"
  | "invalid_transition"
  | "update_before_creation"
  | "update_before_last_update"

export class InvalidSystemIntegrationError extends DomainError {
  readonly code = "invalid_system_integration" as const

  constructor(
    readonly reason: InvalidSystemIntegrationReason,
    cause?: unknown,
  ) {
    super("invalid_system_integration", { cause })
    this.name = "InvalidSystemIntegrationError"
    Object.freeze(this)
  }
}
