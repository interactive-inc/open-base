import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"

/**
 * 検証済みBearerの発行元と期限。値の取得元で署名・issuer・audienceを検証する。
 * `sessionFamilyId` はSessionから発行したtokenだけが持ち、開示直前の検査でもfamilyの未失効を照合する。
 * `machinePrincipalKind` は機械credentialのtokenだけが持つ主体の種類。無ければ種類を評価できない
 * ものとして、最も制限の強いAIエージェントに倒す。
 */
export type SystemReadAuthentication = Readonly<{
  accountId: AccountIdValue["value"]
  tokenVersion: number
  issuedAtMs: number
  expiresAtMs: number
  machineCredentialId: string | null
  identityBindingId: string | null
  sessionFamilyId: string | null
  machinePrincipalKind?: "agent" | "service" | "connector" | null
}>
