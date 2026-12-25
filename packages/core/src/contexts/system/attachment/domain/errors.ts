import { DomainError } from "@open-base/core/lib/errors"

type SystemAttachmentErrorKind =
  | "not_found"
  | "range_not_satisfiable"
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
