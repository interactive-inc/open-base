import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import type { OperationPrincipalKind } from "@open-base/core/system/authorization/domain/definitions/operation-risk.definition"
import { requestChannel } from "@/lib/http/request-channel"

/**
 * 認証middlewareが検証した値だけから、操作の主体の種類を決める。クライアントが名乗るヘッダーは使わない。
 *
 * - 機械credentialのtokenは、主体の種類が `service` か `connector` ならサービス、それ以外と
 *   種類を評価できないものは自律のAIとして扱う。
 * - 人のセッションでも、リモートMCPか自動接続が受け付けた要求は人の代理のAIとして扱う。
 *   CLIの保存済みのセッションを使う手元のMCPは人の要求と区別できない。
 */
export function resolveOperationPrincipal(c: Context<HonoEnv>): OperationPrincipalKind {
  const authentication = c.get("bearerReadAuthentication")
  const machineCredentialId =
    authentication?.machineCredentialId ?? c.get("systemAccessToken")?.machineCredentialId ?? null
  if (machineCredentialId !== null) {
    const kind = authentication?.machinePrincipalKind
    return kind === "service" || kind === "connector" ? "service" : "autonomous_agent"
  }
  if ((c.get("userId") as string | undefined) === undefined) return "anonymous"
  const channel = requestChannel.getStore()
  return channel === "mcp" || channel === "connector" ? "delegated_agent" : "human"
}
