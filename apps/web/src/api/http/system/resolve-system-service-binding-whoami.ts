import { createContext } from "@open-base/core/lib/database/create-context"
import { ResolveServiceBindingAccount } from "@open-base/core/system/identity/interface/queries/resolve-service-binding-account"

/** Service Binding RPCの `whoami` が返す値。structured cloneで渡せる値だけを持つ。 */
export type SystemServiceBindingWhoamiResult =
  | Readonly<{ ok: true; account: Readonly<{ accountId: string }> }>
  | Readonly<{ ok: false; reason: "rejected" | "unavailable" }>

/**
 * 同じCloudflare accountのWorkerからService Binding RPCで渡されたaccess tokenの本人を返す。
 * 拒否理由は区別せず、Account状態の推測を防ぐ。
 */
export async function resolveSystemServiceBindingWhoami(
  context: Readonly<{ env: Parameters<ResolveServiceBindingAccount["execute"]>[0]["env"] }>,
  input: Readonly<{ accessToken: unknown; now: Date }>,
): Promise<SystemServiceBindingWhoamiResult> {
  const resolution = await new ResolveServiceBindingAccount(createContext(context)).execute({
    env: context.env,
    accessToken: input.accessToken,
    now: input.now,
  })
  if (resolution.kind !== "accepted") {
    return { ok: false, reason: resolution.kind }
  }

  return { ok: true, account: { accountId: resolution.accountId } }
}
