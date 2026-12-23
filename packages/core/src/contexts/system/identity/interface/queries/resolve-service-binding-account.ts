import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { ResolveExternalAccessTokenAccountAdapter } from "@open-base/core/system/identity/infrastructure/adapters/resolve-external-access-token-account.adapter"
import type { SystemExternalIdentityContext } from "@open-base/core/system/identity/interface/ports/system-context"
import {
  ResolveBearerAccount,
  type VerifiedExternalAccessTokenAccount,
} from "@open-base/core/system/identity/interface/queries/resolve-bearer-account"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"

type ServiceBindingAccountResolution =
  | Readonly<{
      kind: "accepted"
      accountId: AccountId
      /** HTTP appへ渡す検証済みの主体。呼び出し元のWorkerへは返さない。 */
      account: VerifiedExternalAccessTokenAccount
    }>
  | Readonly<{ kind: "rejected" }>
  | Readonly<{ kind: "unavailable" }>

/** 署名済みaccess tokenとして扱う最大長。超える入力は検証せずに拒否する。 */
const MAX_ACCESS_TOKEN_LENGTH = 8_192

type Props = Readonly<{
  env: (SystemD1Context & SystemExternalIdentityContext)["env"]
  accessToken: unknown
  now: Date
}>

/**
 * Service Binding RPCで渡されたaccess tokenを、RPC入口専用のaudで検証してSystem Accountへ解決する。
 * HTTP APIのBearerとは受理するaudが異なり、委任・交換されたtokenは受理しない。
 * Accountの現在状態はHTTPの外部access tokenと同じ照合を通す。
 * RPCの呼び出し元は型を守らない可能性があるため、文字列以外は拒否する。拒否理由は返さない。
 */
export class ResolveServiceBindingAccount {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<ServiceBindingAccountResolution> {
    if (!Number.isSafeInteger(props.now.getTime())) {
      return { kind: "unavailable" }
    }

    if (
      typeof props.accessToken !== "string" ||
      props.accessToken.length === 0 ||
      props.accessToken.length > MAX_ACCESS_TOKEN_LENGTH
    ) {
      return { kind: "rejected" }
    }

    const external = await new ResolveExternalAccessTokenAccountAdapter(this.c).resolve(
      { env: props.env, purpose: "service_binding" },
      { token: props.accessToken, now: props.now },
    )

    if (external.kind === "unavailable") {
      return { kind: "unavailable" }
    }

    if (external.kind !== "accepted") {
      return { kind: "rejected" }
    }

    const authentication = await new ResolveBearerAccount(this.c).resolveVerifiedExternal({
      external,
      now: props.now,
    })

    if (authentication.kind === "unavailable") {
      return { kind: "unavailable" }
    }

    if (authentication.kind === "rejected") {
      return { kind: "rejected" }
    }

    return { kind: "accepted", accountId: authentication.accountId, account: external }
  }
}
