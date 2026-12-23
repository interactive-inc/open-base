import { readRequestId } from "@/api/error-response/read-request-id"
import { reportApiError } from "@/api/error-response/report-api-error"
import { toHttpException } from "@/lib/to-http-exception"
import { CompanyHTTPException, type CompanyHTTPExceptionStatus } from "@/api/http/company/errors"
import { SystemHTTPException } from "@/api/http/system/errors"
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

/** 識別子だけを `error` に入れて返す、認可と在籍の確認の失敗。 */
const DENIED_CODES = new Set([
  "human_session_required",
  "permission_required",
  "active_employment_required",
  "authorization_changed",
])
const UNAVAILABLE_CODES = new Set([
  "employee_directory_unavailable",
  "organization_unavailable",
  "authorization_unavailable",
  "employment_unavailable",
  "audit_unavailable",
  "disclosure_unavailable",
])

/**
 * API 全体の例外を外部向け JSON に変換し、内部情報を応答へ漏らさない。5xx は必ず記録し、応答に要求の番号を入れて、
 * 利用者の申し出から記録をたどれるようにする。
 */
export function handleApiError<E extends Env>(error: Error, context: Context<E>): Response {
  const requestId = readRequestId(context)
  /** 5xx なら記録し、応答に足す項目を返す。 */
  const trace = (status: number, kind: "expected" | "unhandled" = "expected") => {
    if (status < 500) {
      return {}
    }
    reportApiError(error, context, { kind, status, requestId })
    return requestId === undefined ? {} : { request_id: requestId }
  }

  if (error instanceof UnavailableError && error.code === "routine_audit_unavailable") {
    return context.json({ error: new HTTPException(503).message, ...trace(503) }, 503)
  }
  if (error instanceof ForbiddenError && error.code === "collection_forbidden") {
    return context.json({ error: error.message }, 403)
  }
  if (error instanceof UnavailableError && error.code === "collection_unavailable") {
    return context.json({ error: error.message, ...trace(503) }, 503)
  }
  if (error instanceof ForbiddenError && DENIED_CODES.has(error.code)) {
    return context.json({ error: error.code }, 403)
  }
  if (error instanceof UnavailableError && UNAVAILABLE_CODES.has(error.code)) {
    return context.json({ error: error.code, ...trace(503) }, 503)
  }

  if (error instanceof SystemHTTPException) {
    return context.json(
      { error: error.detail, code: error.code, ...error.metadata, ...trace(error.status) },
      error.status,
    )
  }

  if (error instanceof CompanyHTTPException) {
    if (error.etag !== null) {
      context.header("etag", error.etag)
    }

    return context.json(
      {
        ...error.metadata,
        type: `/problems/${error.code}`,
        title: companyProblemTitleByStatus[error.status],
        status: error.status,
        code: error.code,
        detail: error.detail,
        ...(error.issues === null ? {} : { issues: error.issues }),
        ...trace(error.status),
      },
      error.status,
      { "content-type": "application/problem+json" },
    )
  }

  // ユースケースの失敗は return で受け取って変換するが、照会の途中で投げたものも同じ応答にする。
  const failure = error instanceof ApplicationError ? toHttpException(error) : error
  if (failure instanceof HTTPException) {
    if (failure.cause instanceof ApplicationError) {
      return context.json(
        { error: failure.message, code: failure.cause.code, ...trace(failure.status) },
        failure.status,
      )
    }

    if (failure.res) {
      trace(failure.status)
      return failure.getResponse()
    }

    return context.json({ error: failure.message, ...trace(failure.status) }, failure.status)
  }

  return context.json({ error: "internal server error", ...trace(500, "unhandled") }, 500)
}
