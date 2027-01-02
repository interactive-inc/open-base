/** 署名とIdentity bindingを検証済みの外部access tokenの主体。 */
export type VerifiedExternalAccount = Readonly<{
  accountId: string
  tokenVersion: number
  identityBindingId: string
  issuedAtMs: number
  expiresAtMs: number
}>
