import { findDatabaseFailureKind } from "@open-base/core/lib/d1/find-database-failure-kind"
import { WorkerErrorReporting } from "@open-base/core/lib/worker-error-reporting"
import { describeError } from "@/api/error-response/describe-error"
import type { ErrorEvent, EventHint } from "@sentry/cloudflare"

const reporting = new WorkerErrorReporting()

/** 記録に付ける札。どれも経路のひな形、識別子、番号で、利用者の値を持たない。 */
const TAGS = ["kind", "operation", "method", "route", "status", "request_id", "schedule"] as const

/**
 * Sentry へ送る直前の記録を、送ってよい項目だけで作り直す。例外の本文は識別子か破られた制約の名前に置き換え、
 * 要求、利用者、端末、操作の履歴は持たせない。SDK が集める項目を増やしても、ここに足さない限り送らない。
 */
export function toReportedEvent(event: ErrorEvent, hint: EventHint): ErrorEvent {
  const original = hint.originalException
  const failure = findDatabaseFailureKind(original)
  // SDK は原因を先頭に、投げた例外を末尾に並べる。
  const chain = original instanceof Error ? describeError(original).toReversed() : []
  const values = event.exception?.values ?? []
  const offset = chain.length - values.length
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    // 指定が無いと、収集先が送信元のIPアドレスを利用者として補う。
    sdk: { ...event.sdk, settings: { infer_ip: "never" } },
    debug_meta: event.debug_meta,
    tags: {
      ...Object.fromEntries(
        TAGS.flatMap((tag) => (event.tags?.[tag] === undefined ? [] : [[tag, event.tags[tag]]])),
      ),
      ...(failure === null ? {} : { d1_failure: failure }),
    },
    exception: {
      values: values.map((exception, index) => {
        const description = chain[index + offset]
        return {
          type: description?.name ?? "Error",
          value: description?.code ?? description?.detail ?? "",
          mechanism: exception.mechanism && {
            type: exception.mechanism.type,
            handled: exception.mechanism.handled,
          },
          stacktrace: {
            frames: reporting.frames(exception.stacktrace?.frames),
          },
        }
      }),
    },
  }
}
