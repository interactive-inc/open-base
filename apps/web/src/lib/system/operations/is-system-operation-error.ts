import type { SystemOperationError } from "@/lib/system/operations/errors"
import { ApplicationError } from "@open-base/core/system/identity/application/errors"

export function isSystemOperationError(error: unknown): error is SystemOperationError {
  return error instanceof ApplicationError
}
