import { OperationPrincipalValue } from "@open-base/core/system/authorization/domain/values/operation-principal.value"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { requestChannel } from "@/lib/request-channel"

/**
 * 認証middlewareが検証した値だけから、操作の主体の種類を決める。クライアントが名乗るヘッダーは使わない。
 *
 * - 機械credentialのtokenは、主体の種類が `service` か `connector` ならサービス、それ以外と
 *   種類を評価できないものは自律のAIとして扱う。
 * - 人のセッションでも、リモートMCPか自動接続が受け付けた要求は人の代理のAIとして扱う。
 *   CLIの保存済みのセッションを使う手元のMCPは人の要求と区別できない。
 */
export function resolveOperationPrincipal(c: Context<HonoEnv>) {
  const authentication = c.get("bearerReadAuthentication")
  const machineCredentialId =
    authentication?.machineCredentialId ?? c.get("systemAccessToken")?.machineCredentialId ?? null
  if (machineCredentialId !== null) {
    return new OperationPrincipalValue({
      machineKind: authentication?.machinePrincipalKind ?? null,
    }).kind
  }
  const channel = requestChannel.getStore()
  return new OperationPrincipalValue({
    accountKind: (c.get("userId") as string | undefined) === undefined ? null : "human",
    delegated: channel === "mcp" || channel === "connector",
  }).kind
}
