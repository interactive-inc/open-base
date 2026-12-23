import { expect, test } from "vitest"
import { generateKeyPair, SignJWT, createLocalJWKSet, exportJWK } from "jose"
import { checkAccess } from "./check-access"
import { type Environment } from "./environment"

test("Accessの署名、発行元、宛先、期限、主体、開始時刻を照合する", async () => {
  const { publicKey, privateKey } = await generateKeyPair("RS256")
  const keys = createLocalJWKSet({ keys: [await exportJWK(publicKey)] })
  const env = {
    API_ORIGIN: "https://api.example.com",
    ACCESS_ISSUER: "https://example.cloudflareaccess.com",
    ACCESS_AUDIENCE: "example",
  } as Environment
  const now = Math.floor(Date.now() / 1000)
  const check = async (extra: Record<string, unknown>, key = privateKey) => {
    const jwt = await new SignJWT({
      sub: "subject",
      type: "app",
      iss: env.ACCESS_ISSUER,
      aud: env.ACCESS_AUDIENCE,
      iat: now,
      exp: now + 60,
      ...extra,
    })
      .setProtectedHeader({ alg: "RS256" })
      .sign(key)
    return checkAccess(
      new Request("https://api.example.com/mcp", { headers: { "cf-access-jwt-assertion": jwt } }),
      env,
      () => keys,
    )
  }
  expect(await check({})).toBe(200)
  for (const extra of [
    { type: "org" },
    { exp: now - 10 },
    { nbf: now + 60 },
    { iat: now + 60 },
    { aud: "other" },
    { iss: "other" },
    { sub: "" },
  ]) {
    expect(await check(extra)).toBe(401)
  }
  expect(await check({}, (await generateKeyPair("RS256")).privateKey)).toBe(401)
})
