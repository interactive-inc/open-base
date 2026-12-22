import { createContext } from "@open-base/core/lib/database/create-context"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  ResolveBearerAccountAdapter,
  type VerifiedExternalAccessTokenAccount,
} from "@open-base/core/system/identity/infrastructure/adapters/auth/resolve-bearer-account.adapter"
import { ResolveExternalAccessTokenAccountAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/resolve-external-access-token-account.adapter"

type SystemServiceBindingAccountResolution =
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

/**
 * Service Binding RPCで渡されたaccess tokenを、RPC入口専用のaudで検証してSystem Accountへ解決する。
 * HTTP APIのBearerとは受理するaudが異なり、委任・交換されたtokenは受理しない。
 * Accountの現在状態はHTTPの外部access tokenと同じ照合を通す。
 * RPCの呼び出し元は型を守らない可能性があるため、文字列以外は拒否する。拒否理由は返さない。
 */
export async function resolveSystemServiceBindingAccount(
  context: Readonly<{
    env: Parameters<ResolveBearerAccountAdapter["forIdentity"]>[0]["env"]
  }>,
  input: Readonly<{ accessToken: unknown; now: Date }>,
): Promise<SystemServiceBindingAccountResolution> {
  if (!Number.isSafeInteger(input.now.getTime())) {
    return { kind: "unavailable" }
  }
  if (
    typeof input.accessToken !== "string" ||
    input.accessToken.length === 0 ||
    input.accessToken.length > MAX_ACCESS_TOKEN_LENGTH
  ) {
    return { kind: "rejected" }
  }

  const external = await new ResolveExternalAccessTokenAccountAdapter(
    createContext(context),
  ).resolve(
    {
      env: context.env,
      purpose: "service_binding",
    },
    { token: input.accessToken, now: input.now },
  )
  if (external.kind === "unavailable") {
    return { kind: "unavailable" }
  }
  if (external.kind !== "accepted") {
    return { kind: "rejected" }
  }

  const authentication = await new ResolveBearerAccountAdapter(
    createContext(context),
  ).resolveVerifiedExternal({ external, now: input.now })
  if (authentication.kind === "unavailable") {
    return { kind: "unavailable" }
  }
  if (authentication.kind === "rejected") {
    return { kind: "rejected" }
  }

  return { kind: "accepted", accountId: authentication.accountId, account: external }
}
