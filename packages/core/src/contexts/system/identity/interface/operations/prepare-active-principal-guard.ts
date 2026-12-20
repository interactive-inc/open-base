import {
  SystemActivePrincipalGuardAdapter,
  type SystemPrincipalKind,
} from "@open-base/core/system/identity/infrastructure/adapters/iam/system-active-principal-guard.adapter"

/**
 * 業務が主体を担当者などとして指すときに、保存と同じバッチに並べる文を返す。主体が指定の種類で、アカウントが有効で
 * なければバッチ全体を中断する。
 */
export function prepareActivePrincipalGuard(
  db: D1Database,
  principalId: string,
  kinds: ReadonlyArray<SystemPrincipalKind>,
): D1PreparedStatement {
  return new SystemActivePrincipalGuardAdapter({ env: { DB: db } }).prepare(principalId, kinds)
}
