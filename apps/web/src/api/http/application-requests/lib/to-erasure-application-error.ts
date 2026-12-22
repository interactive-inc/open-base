import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/attachments/errors"

export function toErasureApplicationError(error: AttachmentErasureError): ApplicationError {
  switch (error.code) {
    case "forbidden":
      return new ForbiddenError("personal data erasure is not permitted", "forbidden", {
        cause: error,
      })
    case "not_found":
      return new NotFoundError("erasure target not found", "erasure_target_not_found", {
        cause: error,
      })
    case "invalid":
      return new UnprocessableError("erasure request is invalid", "erasure_invalid", {
        cause: error,
      })
    case "unavailable":
      return new UnexpectedError("personal data erasure is unavailable", { cause: error })
    default:
      return new ConflictError(`erasure ${error.code.replace("_", " ")}`, `erasure_${error.code}`, {
        cause: error,
      })
  }
}
