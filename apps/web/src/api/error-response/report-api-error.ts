import { describeError } from "@/api/error-response/describe-error"
import { appOperation } from "@/lib/http/app-operation"
import type { Bindings } from "@/bindings"
import type { Context, Env } from "hono"

const DELIVERY_TIMEOUT_MILLISECONDS = 5000

const reporterOf = (env: unknown): Bindings["ERROR_REPORTER"] =>
  env && typeof env === "object" && "ERROR_REPORTER" in env
    ? (env as Pick<Bindings, "ERROR_REPORTER">).ERROR_REPORTER
    : undefined

async function deliver(reporter: NonNullable<Bindings["ERROR_REPORTER"]>, body: string) {
  try {
    const response = await reporter.fetch(
      new Request("https://errors.example.com/events", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MILLISECONDS),
      }),
    )
    if (!response.ok) console.warn('{"event":"error_report_failed"}')
  } catch {
    console.warn('{"event":"error_report_failed"}')
  }
}

/**
 * 5xxで終わる失敗を記録する。実行ログには必ず残し、`ERROR_REPORTER` を構成した配備では同じ内容を障害の収集先へも渡す。
 * 渡せなくても応答は変えない。同じ要求は `request_id` で突き合わせる。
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
  const record = JSON.stringify({
    event: operation ? "app_error" : "api_error",
    kind: input.kind,
    operation,
    method: context.req.method,
    route: context.req.routePath,
    status: input.status,
    request_id: input.requestId,
    errors: describeError(error),
  })
  console.error(record)
  const reporter = reporterOf(context.env)
  if (!reporter) return
  const delivery = deliver(reporter, record)
  try {
    context.executionCtx.waitUntil(delivery)
  } catch {
    // 実行環境が無い呼び出し（テストなど）では、配送を待たない。
  }
}
