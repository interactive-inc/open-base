import { SystemHTTPException } from "@/lib/system/errors"

export function isSystemHttpError(error: unknown): error is SystemHTTPException {
  return error instanceof SystemHTTPException
}
