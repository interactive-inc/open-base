import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

/**
 * 検証済みBearerの発行元と期限。値の取得元で署名・issuer・audienceを検証する。
 * `sessionFamilyId` はSessionから発行したtokenだけが持ち、開示直前の検査でもfamilyの未失効を照合する。
 */
export type SystemReadAuthentication = Readonly<{
  accountId: AccountId
  tokenVersion: number
  issuedAtMs: number
  expiresAtMs: number
  machineCredentialId: string | null
  identityBindingId: string | null
  sessionFamilyId: string | null
}>
