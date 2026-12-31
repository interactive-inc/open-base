import { z } from "zod"
import type { OidcConfiguration } from "./oidc-configuration.ts"
import type { OidcProviderMetadata } from "./oidc-provider-metadata.ts"

type ProviderFetch = (url: string, init: RequestInit) => Promise<Response>

/** 認可codeをPKCEのverifierと一緒にID tokenへ交換する。 */
export async function exchangeOidcCode(
  input: Readonly<{
    configuration: OidcConfiguration
    provider: OidcProviderMetadata
    code: string
    codeVerifier: string
    redirectUri: string
  }>,
  fetcher: ProviderFetch = fetch,
): Promise<string | Error> {
  try {
    const body = new URLSearchParams({
      grant_type: "authorization_code",
      code: input.code,
      redirect_uri: input.redirectUri,
      code_verifier: input.codeVerifier,
      client_id: input.configuration.clientId,
    })
    const headers: Record<string, string> = {
      "content-type": "application/x-www-form-urlencoded",
      accept: "application/json",
    }
    const secret = input.configuration.clientSecret
    if (secret !== null) {
      const encode = (value: string) => encodeURIComponent(value)
      headers.authorization = `Basic ${btoa(`${encode(input.configuration.clientId)}:${encode(secret)}`)}`
    }
    const response = await fetcher(input.provider.tokenEndpoint, {
      method: "POST",
      // 認可コードと本人確認の秘密は、指定された交換先だけに渡す。
      redirect: "manual",
      headers,
      body,
      signal: AbortSignal.timeout(10_000),
    })
    if (!response.ok) {
      void response.body?.cancel().catch(() => {})
      return new Error("OIDC code exchange failed")
    }
    const parsed = z
      .object({ id_token: z.string().min(1).max(16_384) })
      .safeParse(await response.json())
    return parsed.success ? parsed.data.id_token : new Error("OIDC token response is invalid")
  } catch (caught) {
    return caught instanceof Error ? caught : new Error("OIDC code exchange failed")
  }
}
