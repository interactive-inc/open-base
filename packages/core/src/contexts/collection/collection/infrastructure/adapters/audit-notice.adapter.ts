import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"

type Props = Readonly<{
  /** 配備ごとに設定した監査の通知先。無ければ送れない。 */
  service: { fetch(request: Request): Promise<Response> } | undefined
  message: Record<string, unknown>
}>

/** 監視する人への通知を、監査の通知先へ送る。 */
export class AuditNoticeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<UnavailableError | null> {
    const unavailable = new UnavailableError("audit_notice_unavailable")

    if (!props.service) {
      return unavailable
    }

    const response = await props.service
      .fetch(
        new Request("https://notify.example.com/exception", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(props.message),
          signal: AbortSignal.timeout(5000),
        }),
      )
      .catch(() => null)

    return response?.ok ? null : unavailable
  }
}
