import type { JWTVerifyGetKey } from "jose"

/** 発行者のdiscoveryから読んだ、サインインと検証に使う値。 */
export type OidcProviderMetadata = Readonly<{
  issuer: string
  authorizationEndpoint: string
  tokenEndpoint: string
  algorithms: ReadonlyArray<string>
  keys: JWTVerifyGetKey
  /** 発行者が `prompt=login`（認証し直しの強制）を受け付けると宣言しているか。 */
  supportsLoginPrompt: boolean
}>
