/** OIDCのサインインに使う設定。発行者の検証、codeの交換、ID tokenの検証が同じ設定を使う。 */
export type OidcConfiguration = Readonly<{
  issuer: string
  clientId: string
  /** public clientなら null。PKCEは常に使う。 */
  clientSecret: string | null
  /** API用やService Binding用のaud。これを含むID tokenはサインインに使わない。 */
  excludedAudiences: ReadonlyArray<string>
}>
