import { DomainError } from "@open-base/core/lib/errors"

export type SystemAttachmentErrorKind =
  | "not_found"
  | "payload_too_large"
  | "unexpected"
  | "unprocessable"
  | "unavailable"
  | "validation"

export class SystemAttachmentError extends DomainError {
  constructor(
    readonly kind: SystemAttachmentErrorKind,
    readonly code: string,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options)
    this.name = "SystemAttachmentError"
    Object.freeze(this)
  }
}
