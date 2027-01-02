import { measure } from "@/lib/telemetry"
import { gateway } from "./worker/gateway"
import type { Environment } from "./worker/environment"
import { runCreditLimitReviewNotice } from "@/api/scheduled/run-credit-limit-review-notice"
import { runScheduledAttachmentPurge } from "@/api/scheduled/run-attachment-purge"
import { runScheduledAttachmentReconciliation } from "@/api/scheduled/run-attachment-reconciliation"
import { measureDatabaseSize } from "@/api/scheduled/measure-database-size"
import { runScheduledCompanyTodayRefresh } from "@/api/scheduled/run-company-today-refresh"
import { runScheduledWhistleblowingIntakeNotice } from "@/api/scheduled/run-whistleblowing-intake-notice"
import { executeServiceBindingRequest } from "@/api/http/auth/execute-service-binding-request"
import { createRuntimeApp } from "@/api/runtime-app"
import type { Bindings } from "@/bindings"
import { resolveSystemServiceBindingWhoami } from "@/api/http/system/resolve-system-service-binding-whoami"
import { sentryOptions } from "@/api/error-response/sentry-options"
import { setTag, withSentry } from "@sentry/cloudflare"
import { WorkerEntrypoint } from "cloudflare:workers"

/** Service Binding RPCの `request` が受け取る要求。実行時にはすべての項目を検証し直す。 */
type ServiceBindingRequestInput = Readonly<{
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE"
  /** 先頭が `/` の絶対path。queryは含めず `query` で渡す。 */
  path: string
  query?: Readonly<Record<string, string>>
  /** JSONとして送る本文。GET・HEADでは渡さない。 */
  body?: unknown
  /** 書き込みの再送を同一要求として扱うUUID。任意headerは受け取らない。 */
  idempotencyKey?: string
}>

// route module は要求された経路の分だけ評価する。全route を静的に import する app.ts は
// isolate のメモリ上限を超え、isolate が要求ごとに作り直されて毎回全評価の CPU を払う。
// RPCもHTTPと同じルート定義を使う。
const app = createRuntimeApp()

/**
 * 同じCloudflare accountのWorkerがService Bindingで呼ぶRPC入口。公開URLからは到達できない。
 * `cloudflare:workers` はbunのテストから読めないため、検証の本体はSystemの
 * resolveSystemServiceBindingWhoami に置き、ここでは時刻を決めて渡すだけにする。
 */
class ServiceBindingHandler extends WorkerEntrypoint<Bindings> {
  async whoami(accessToken: string): ReturnType<typeof resolveSystemServiceBindingWhoami> {
    return await resolveSystemServiceBindingWhoami(
      { env: this.env },
      { accessToken, now: new Date(this.env.NOW ?? Date.now()) },
    )
  }

  /**
   * access tokenの本人として、HTTP APIと同じappへ要求を通す。認可はその本人のHTTP呼び出しと同じ。
   * どの操作を利用者へ開くかは、bindingを持つWorkerが決める。
   */
  async request(
    accessToken: string,
    input: ServiceBindingRequestInput,
  ): ReturnType<typeof executeServiceBindingRequest> {
    return await executeServiceBindingRequest({
      app,
      env: this.env,
      executionContext: this.ctx,
      accessToken,
      input,
    })
  }
}

export const ServiceBindingEntrypoint = withSentry(sentryOptions, ServiceBindingHandler)

const handler = {
  fetch: gateway.fetch,
  async scheduled(controller: ScheduledController, env: Environment) {
    const started = Date.now()
    let outcome = "failed"
    setTag("schedule", controller.cron)
    try {
      await scheduled(controller, env)
      outcome = "succeeded"
    } finally {
      const duration = Math.max(0, Date.now() - started)
      measure(env.OPERATION_METRICS, "cron", controller.cron, "worker", outcome, duration)
      if (env.OPERATION_LOGS === "1") {
        console.log(
          JSON.stringify({
            event: "scheduled_operation",
            schedule: controller.cron,
            outcome,
            duration_ms: duration,
          }),
        )
      }
    }
  },
}

export default withSentry(sentryOptions, handler)

async function scheduled(controller: ScheduledController, env: Environment) {
  if (controller.cron === "2-59/5 * * * *") {
    const { monitorArchive } = await import("./api/http/app/monitor-archive")
    await monitorArchive(env, "verify")
    return
  }
  if (controller.cron === "*/5 * * * *") {
    const { sendNotificationEmails } = await import("./api/scheduled/send-notification-emails")
    const { remindReviews } = await import("./api/http/app/remind-reviews")
    const { monitorArchive } = await import("./api/http/app/monitor-archive")
    const results = await Promise.all([
      runScheduledCompanyTodayRefresh({ env, clock: () => new Date() }),
      remindReviews(env),
      sendNotificationEmails(env, new Date()),
      monitorArchive(env, "deliver"),
    ])
    if (results[0] instanceof Error) {
      throw results[0]
    }
    return
  }
  if (controller.cron === "17 * * * *") {
    // 通報の新しい受付の知らせは、添付の掃除と同じ毎時の起動で送る。受け付けた時刻と通知の時刻を切り離すため、
    // 前の日までの受付だけを知らせる。
    const clock = () => new Date()
    const [purged, noticed] = await Promise.all([
      runScheduledAttachmentPurge({ env, clock }),
      runScheduledWhistleblowingIntakeNotice({ env, clock }),
      runCreditLimitReviewNotice({ env, clock }),
    ])
    if (purged instanceof Error) {
      throw purged
    }
    if (noticed instanceof Error) {
      throw noticed
    }
    return
  }
  if (controller.cron !== "47 * * * *") {
    throw new Error("Unknown schedule")
  }
  const [reconciled, measured] = await Promise.all([
    runScheduledAttachmentReconciliation({ env, clock: () => new Date() }),
    measureDatabaseSize(env),
  ])
  if (reconciled instanceof Error) {
    throw reconciled
  }
  if (measured instanceof Error) {
    throw measured
  }
}
