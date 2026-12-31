import { AuthorizationRecheckFailureValue } from "@open-base/core/system/authorization/domain/values/authorization-recheck-failure.value"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"
import type { SystemHTTPExceptionProps } from "@/api/http/system/errors"

/** 開示設定の検証・版競合・資格失効をHTTPの失敗へ変換する。 */
export function toAuditDisclosureHttpFailure(cause: Error | "forbidden"): SystemHTTPExceptionProps {
  if (
    cause === "forbidden" ||
    new AuthorizationRecheckFailureValue({ cause }).rejects("human") ||
    new AuthorizationRecheckFailureValue({ cause }).rejects("read") ||
    (cause instanceof SystemAuditDisclosureError && cause.kind === "forbidden")
  ) {
    return { status: 403, code: "forbidden", detail: "開示設定を操作する権限がありません", cause }
  }
  if (cause instanceof SystemAuditDisclosureError && cause.kind === "invalid") {
    return { status: 400, code: "audit_disclosure_invalid", detail: "開示設定が不正です", cause }
  }
  if (cause instanceof SystemAuditDisclosureError && cause.kind === "conflict") {
    return {
      status: 409,
      code: "audit_disclosure_conflict",
      detail: "開示設定の版または再送内容が一致しません",
      cause,
    }
  }
  return {
    status: 503,
    code: "audit_disclosure_unavailable",
    detail: "開示設定を確認できません",
    cause,
  }
}
