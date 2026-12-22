import { z } from "zod"
import { zSessionFamilyId } from "@open-base/core/system/identity/lib/authentication/session-family-id"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"

/**
 * 検証済みBearerの発行元と期限。値の取得元で署名・issuer・audienceを検証する。
 * `sessionFamilyId` はSessionから発行したtokenだけが持ち、開示直前の検査でもfamilyの未失効を照合する。
 * `machinePrincipalKind` は機械credentialのtokenだけが持つ主体の種類。無ければ種類を評価できない
 * ものとして、最も制限の強いAIエージェントに倒す。
 */
export type SystemReadAuthentication = Readonly<{
  accountId: AccountId
  tokenVersion: number
  issuedAtMs: number
  expiresAtMs: number
  machineCredentialId: string | null
  identityBindingId: string | null
  sessionFamilyId: string | null
  machinePrincipalKind?: "agent" | "service" | "connector" | null
}>

/** 人のログインコードを、検証済みのアカウント世代とセッション系列に結び付ける。 */
export function authenticationOrigin(authentication: SystemReadAuthentication, familyId: unknown) {
  const accountId = zAccountId.safeParse(authentication.accountId)
  const tokenVersion = z.number().int().nonnegative().safeParse(authentication.tokenVersion)
  const sessionFamilyId = zSessionFamilyId.nullable().safeParse(familyId)
  if (!accountId.success || !tokenVersion.success || !sessionFamilyId.success) {
    return new Error("browser login code is unavailable")
  }
  if (authentication.machineCredentialId !== null) {
    return null
  }
  return Object.freeze({
    accountId: accountId.data,
    tokenVersion: tokenVersion.data,
    sessionFamilyId: sessionFamilyId.data,
    machineCredentialId: authentication.machineCredentialId,
    identityBindingId: authentication.identityBindingId,
  })
}
