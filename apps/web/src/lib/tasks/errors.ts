import { SystemHTTPException } from "@/lib/system/errors"
import type { SystemWorkItemError } from "@/contexts/operations/tasks/domain/errors"

export class SystemWorkItemHttpError extends SystemHTTPException {
  constructor(error: SystemWorkItemError) {
    const statuses = {
      invalid: 400,
      forbidden: 403,
      not_found: 404,
      conflict: 409,
      unavailable: 503,
    } as const
    super({
      status: statuses[error.kind],
      code: error.message,
      detail: error.message,
      cause: error,
    })
  }
}
