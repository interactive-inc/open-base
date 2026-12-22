import { appOperation } from "@/lib/http/operation-log"
import { CompanyHTTPException, type CompanyHTTPExceptionStatus } from "@/lib/company/errors"
import { SystemHTTPException } from "@/lib/system/errors"
import { ApplicationError, ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context, Env } from "hono"
import { HTTPException } from "hono/http-exception"

const companyProblemTitleByStatus: Readonly<Record<CompanyHTTPExceptionStatus, string>> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  413: "Content Too Large",
  415: "Unsupported Media Type",
  422: "Unprocessable Content",
  423: "Locked",
  429: "Too Many Requests",
  500: "Internal Server Error",
  502: "Bad Gateway",
  503: "Service Unavailable",
}

/**
 * API 全体の例外を外部向け JSON に変換し、内部情報を応答へ漏らさない。
 */
export function handleApiError<E extends Env>(error: Error, context: Context<E>): Response {
  if (error instanceof UnavailableError && error.code === "routine_audit_unavailable")
    return context.json({ error: new HTTPException(503).message }, 503)
  if (error instanceof ForbiddenError && error.code === "collection_forbidden")
    return context.json({ error: error.message }, 403)
  if (error instanceof UnavailableError && error.code === "collection_unavailable")
    return context.json({ error: error.message }, 503)
  const report = (kind: "expected" | "unhandled") => {
    const variables: unknown = context.var
    const audit =
      variables && typeof variables === "object" && "auditContext" in variables
        ? variables.auditContext
        : null
    const requestId =
      audit &&
      typeof audit === "object" &&
      "requestId" in audit &&
      typeof audit.requestId === "string"
        ? audit.requestId
        : undefined
    console.error(
      JSON.stringify({
        event: appOperation(context.req.path) ? "app_error" : "api_error",
        kind,
        operation: appOperation(context.req.path),
        request_id: requestId,
      }),
    )
  }
  if (
    error instanceof ForbiddenError &&
    [
      "human_session_required",
      "permission_required",
      "active_employment_required",
      "authorization_changed",
    ].includes(error.code)
  )
    return context.json({ error: error.code }, 403)
  if (
    error instanceof UnavailableError &&
    [
      "employee_directory_unavailable",
      "organization_unavailable",
      "authorization_unavailable",
      "employment_unavailable",
      "audit_unavailable",
      "disclosure_unavailable",
    ].includes(error.code)
  )
    return context.json({ error: error.code }, 503)
  if (error instanceof SystemHTTPException) {
    if (error.status >= 500) report("expected")

    return context.json({ error: error.detail, code: error.code, ...error.metadata }, error.status)
  }

  if (error instanceof CompanyHTTPException) {
    if (error.status >= 500) report("expected")
    if (error.etag !== null) context.header("etag", error.etag)

    return context.json(
      {
        ...error.metadata,
        type: `/problems/${error.code}`,
        title: companyProblemTitleByStatus[error.status],
        status: error.status,
        code: error.code,
        detail: error.detail,
        ...(error.issues === null ? {} : { issues: error.issues }),
      },
      error.status,
      { "content-type": "application/problem+json" },
    )
  }

  if (error instanceof HTTPException) {
    if (error.cause instanceof ApplicationError) {
      if (error.status >= 500) {
        report("expected")
      }

      return context.json({ error: error.message, code: error.cause.code }, error.status)
    }

    if (error.res) {
      return error.getResponse()
    }

    return context.json({ error: error.message }, error.status)
  }

  report("unhandled")

  return context.json({ error: "internal server error" }, 500)
}
