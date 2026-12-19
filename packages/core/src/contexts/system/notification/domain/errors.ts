import { DomainError } from "@open-base/core/lib/errors"

export const invalidNotificationDeliveryBatchReasons = Object.freeze([
  "duplicate_delivery_id",
  "duplicate_message_recipient",
  "invalid_shape",
] as const)

export type InvalidNotificationDeliveryBatchReason =
  (typeof invalidNotificationDeliveryBatchReasons)[number]

export const invalidNotificationDeliveryReasons = Object.freeze([
  "invalid_shape",
  "read_before_delivery",
  "dismiss_before_delivery",
  "dismissed",
  "transition_before_last_update",
] as const)

export type InvalidNotificationDeliveryReason = (typeof invalidNotificationDeliveryReasons)[number]

export const invalidNotificationMessageReasons = Object.freeze(["invalid_shape"] as const)

export type InvalidNotificationMessageReason = (typeof invalidNotificationMessageReasons)[number]

export class InvalidNotificationDeliveryBatchError extends DomainError {
  readonly code = "invalid_notification_delivery_batch" as const

  constructor(
    readonly reason: InvalidNotificationDeliveryBatchReason,
    cause?: unknown,
  ) {
    super("invalid_notification_delivery_batch", { cause })
    this.name = "InvalidNotificationDeliveryBatchError"
    Object.freeze(this)
  }
}

export class InvalidNotificationDeliveryError extends DomainError {
  readonly code = "invalid_notification_delivery" as const

  constructor(
    readonly reason: InvalidNotificationDeliveryReason,
    cause?: unknown,
  ) {
    super("invalid_notification_delivery", { cause })
    this.name = "InvalidNotificationDeliveryError"
    Object.freeze(this)
  }
}

export class InvalidNotificationMessageError extends DomainError {
  readonly code = "invalid_notification_message" as const

  constructor(
    readonly reason: InvalidNotificationMessageReason,
    cause?: unknown,
  ) {
    super("invalid_notification_message", { cause })
    this.name = "InvalidNotificationMessageError"
    Object.freeze(this)
  }
}
