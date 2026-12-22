import { toReportedEvent } from "@/api/error-response/to-reported-event"
import type { Bindings } from "@/bindings"
import { type CloudflareOptions, linkedErrorsIntegration } from "@sentry/cloudflare"

/**
 * Sentry の設定。`SENTRY_DSN` が無い配備では何も送らない。障害の例外だけを送り、要求の内容、利用者、性能の計測、
 * ログは集めない。`SENTRY_ENVIRONMENT` と `SENTRY_RELEASE` は SDK が環境変数から読む。
 */
export function sentryOptions(env: Pick<Bindings, "SENTRY_DSN">): CloudflareOptions {
  return {
    dsn: env.SENTRY_DSN,
    defaultIntegrations: false,
    // 同じ例外が続いても要求ごとに引けるように、重複の除去は入れない。
    integrations: [linkedErrorsIntegration()],
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      stackFrameVariables: false,
      frameContextLines: 0,
    },
    maxBreadcrumbs: 0,
    sendClientReports: false,
    traceLifecycle: "static",
    beforeSendTransaction: () => null,
    beforeSend: toReportedEvent,
  }
}
