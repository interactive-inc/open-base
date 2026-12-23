import { SystemHTTPException } from "@/api/http/system/errors"
import type { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

export class SystemWorkItemHttpError extends SystemHTTPException {
  constructor(error: SystemWorkItemError) {
    const statuses = {
      invalid: 400,
      forbidden: 403,
      not_found: 404,
      conflict: 409,
      unavailable: 503,
      approved: 409,
      referenced: 409,
    } as const

    super({
      status: statuses[error.kind],
      code: error.message,
      detail: error.message,
      cause: error,
    })
  }
}
