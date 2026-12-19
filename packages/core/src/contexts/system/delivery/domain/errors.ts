import { DomainError } from "@open-base/core/lib/errors"

export type InvalidSystemDeliveryReason =
  | "invalid_shape"
  | "invalid_transition"
  | "lease_mismatch"
  | "outside_lease"
  | "update_before_creation"
  | "update_before_last_update"

export class InvalidSystemDeliveryError extends DomainError {
  readonly code = "invalid_system_delivery" as const

  constructor(
    readonly reason: InvalidSystemDeliveryReason,
    cause?: unknown,
  ) {
    super("invalid_system_delivery", { cause })
    this.name = "InvalidSystemDeliveryError"
    Object.freeze(this)
  }
}
