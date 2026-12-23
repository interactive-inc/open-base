import type { SystemHTTPExceptionProps } from "@/api/http/system/errors"

export function auditReadFailure(
  cause: Error | "forbidden" | "audit_unavailable",
): SystemHTTPExceptionProps {
  if (cause === "audit_unavailable") {
    return { status: 503, code: "audit_unavailable", detail: "監査を記録できません" }
  }
  if (cause === "forbidden") {
    return { status: 403, code: "forbidden", detail: "監査の開示条件を満たしていません" }
  }
  return { status: 503, code: "audit_unavailable", detail: "監査の開示条件を確認できません", cause }
}
