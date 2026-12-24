import type { Context } from "@open-base/core/lib/database/execution-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ForbiddenError, UnavailableError } from "@open-base/core/lib/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

type Props = Readonly<{
  authentication: SystemReadAuthentication | undefined
  /** どれか一つを持てば送れる権限。 */
  permissions: readonly string[]
}>

/**
 * 通知を送る人の権限を読み、通知を保存する実行環境を返す。読んだ権限と資格が保存の時にも変わっていないことを、通知と
 * 同じバッチで確かめる。
 */
export class AuthorizeNotificationSender {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<Context | ForbiddenError | UnavailableError> {
    if (props.authentication === undefined) {
      return new ForbiddenError("cannot send notification", "notification_forbidden")
    }

    const now = this.c.var.now()

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: props.authentication,
      at: now,
    })

    if (proof instanceof Error) {
      return new UnavailableError("authorization_unavailable", undefined, { cause: proof })
    }

    if (
      proof === null ||
      !props.permissions.some((permission) => proof.permissionKeys.has(permission))
    ) {
      return new ForbiddenError("cannot send notification", "notification_forbidden")
    }

    const guards = proof.assertions(now)

    if (guards instanceof Error) {
      return new UnavailableError("authorization_unavailable", undefined, { cause: guards })
    }

    return withRevisionAccess(this.c, {
      accountId: props.authentication.accountId,
      requestId: this.c.var.auditContext?.requestId ?? this.c.var.uuid(),
      now,
      guards,
      disclose: async () => {},
      audit: () => [],
    })
  }
}
