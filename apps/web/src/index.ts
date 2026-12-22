import { measure } from "@/lib/http/telemetry"
import { gateway } from "./worker/gateway"
import type { Environment } from "./worker/access"
import { runScheduledAttachmentPurge } from "@/api/scheduled/run-attachment-purge"
import { runScheduledAttachmentReconciliation } from "@/api/scheduled/run-attachment-reconciliation"
import { runScheduledWhistleblowingIntakeNotice } from "@/api/scheduled/run-whistleblowing-intake-notice"
import {
  executeServiceBindingRequest,
  type ServiceBindingRequestInput,
  type ServiceBindingRequestResult,
} from "@/api/http/service-binding/execute-service-binding-request"
import { createRuntimeApp } from "@/api/runtime-app"
import type { Bindings } from "@/bindings"
import {
  resolveSystemServiceBindingWhoami,
  type SystemServiceBindingWhoamiResult,
} from "@/lib/system/operations/resolve-system-service-binding-whoami"
import { sentryOptions } from "@/api/error-response/sentry-options"
import { setTag, withSentry } from "@sentry/cloudflare"
import { WorkerEntrypoint } from "cloudflare:workers"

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
  async whoami(accessToken: string): Promise<SystemServiceBindingWhoamiResult> {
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
  ): Promise<ServiceBindingRequestResult> {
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
    const { monitorArchive } = await import("./lib/collection/monitor-archive")
    await monitorArchive(env, "verify")
    return
  }
  if (controller.cron === "*/5 * * * *") {
    const { remindReviews } = await import("./lib/collection/remind-reviews")
    const { monitorArchive } = await import("./lib/collection/monitor-archive")
    await Promise.all([remindReviews(env), monitorArchive(env, "deliver")])
    return
  }
  if (controller.cron === "17 * * * *") {
    // 通報の新しい受付の知らせは、添付の掃除と同じ毎時の起動で送る。受け付けた時刻と通知の時刻を切り離すため、
    // 前の日までの受付だけを知らせる。
    const clock = () => new Date()
    const [purged, noticed] = await Promise.all([
      runScheduledAttachmentPurge({ env, clock }),
      runScheduledWhistleblowingIntakeNotice({ env, clock }),
    ])
    if (purged instanceof Error) {
      throw purged
    }
    if (noticed instanceof Error) {
      throw noticed
    }
    return
  }
  const run = controller.cron === "47 * * * *" ? runScheduledAttachmentReconciliation : null
  if (!run) {
    throw new Error("Unknown schedule")
  }
  const result = await run({ env, clock: () => new Date() })
  if (result instanceof Error) {
    throw result
  }
}
