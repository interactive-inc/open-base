import type { Context } from "@open-base/core/lib/database/execution-context"
import { LoginRateLimitKeyValue } from "@open-base/core/system/identity/domain/values/auth/login-rate-limit-key.value"

type Deps = Readonly<{
  rateLimit: Readonly<{
    isLimited: (
      props: Readonly<{
        key: string
        now?: number
      }>,
    ) => Promise<boolean>
    record: (
      props: Readonly<{
        key: string
        now?: number
      }>,
    ) => Promise<void>
  }>
}>

type Props = Readonly<{
  email: string
  clientIp: string | null
}>

/** パスワード再設定要求を受け付ける。 */
export class AcceptPasswordResetRequest {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<boolean> {
    const rateLimitKey = LoginRateLimitKeyValue.login(props.clientIp, props.email).toString()

    const now = this.c.var.now().getTime()

    if (await this.deps.rateLimit.isLimited({ key: rateLimitKey, now })) {
      return false
    }

    await this.deps.rateLimit.record({ key: rateLimitKey, now })

    return true
  }
}
