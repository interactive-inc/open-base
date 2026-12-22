import { describeError } from "@/api/error-response/describe-error"
import { appOperation } from "@/lib/http/app-operation"
import { captureException } from "@sentry/cloudflare"
import type { Context, Env } from "hono"

/**
 * 5xxで終わる失敗を記録する。実行ログには必ず残し、`SENTRY_DSN` を設定した配備では Sentry へも送る。送信は応答の後に行い、
 * 送れなくても応答は変えない。同じ要求は `request_id` で突き合わせる。
 */
export function reportApiError<E extends Env>(
  error: Error,
  context: Context<E>,
  input: Readonly<{
    kind: "expected" | "unhandled"
    status: number
    requestId: string | undefined
  }>,
): void {
  const operation = appOperation(context.req.path)
  const tags = {
    kind: input.kind,
    operation,
    method: context.req.method,
    route: context.req.routePath,
    status: input.status,
    request_id: input.requestId,
  }
  console.error(
    JSON.stringify({
      event: operation ? "app_error" : "api_error",
      ...tags,
      errors: describeError(error),
    }),
  )
  captureException(error, { tags })
}
