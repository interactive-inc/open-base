import { ApplicationError } from "@open-base/core/lib/errors"
import { HTTPException } from "hono/http-exception"
import { toHttpException } from "@/lib/to-http-exception"

export function httpFailureStatus(error: unknown) {
  if (error instanceof ApplicationError) {
    return toHttpException(error).status
  }

  return error instanceof HTTPException ? error.status : 500
}
