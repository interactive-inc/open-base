import { resolve } from "node:path"
import { expect, test, vi } from "vitest"
import { serveTestHttp } from "../../../../scripts/test-http"
import { waitForDeviceLogin } from "@/lib/auth/device-login"
import { createClient } from "@/lib/http/hc-client"
import { createCliTestClient } from "@/tests/support/cli-test-client"
import { createCliFixtures } from "@/tests/support/create-cli-fixtures"

const fixtures = createCliFixtures("http-failures")

test("実際の HTTP で圧縮した本文を読めなくても、状態を保ち、認証の失敗も再送しない", async () => {
  const seen: string[] = []
  const server = await serveTestHttp({
    port: 0,
    fetch(request) {
      const path = new URL(request.url).pathname
      seen.push(path)
      return new Response("broken compressed body", {
        status: path.endsWith("/current-profile") ? 429 : path.endsWith("/token") ? 503 : 401,
        headers: { "content-encoding": "gzip" },
      })
    },
  })
  const baseUrl = server.url.toString()
  const cli = createCliTestClient({
    entry: resolve(import.meta.dirname, "../../index.ts"),
    baseUrl,
    configDirectory: fixtures.directory,
  })
  try {
    const id = "研究/開発\\部?#%2F"
    const account = await cli(["accounts", "show", id])
    expect(account.code).toBe(1)
    expect(account.stderr.trim()).toBe(
      "ERR 401 応答本文を読み取れませんでした\n認証されていません。'base login' でログインしてください。",
    )
    const profile = await cli(["whoami"])
    expect(profile.code).toBe(1)
    expect(profile.stderr.trim()).toBe("ERR 429 応答本文を読み取れませんでした")
    await expect(
      waitForDeviceLogin(baseUrl, {
        deviceCode: "example",
        userCode: "ABCD-EFGH",
        verificationUrl: new URL("/device", baseUrl).toString(),
        expiresAt: Date.now() + 60_000,
        intervalMilliseconds: 1,
      }),
    ).rejects.toMatchObject({ status: 503, message: "ERR 503 応答本文を読み取れませんでした" })
    expect(seen).toEqual([
      `/api/system/accounts/${encodeURIComponent(id)}`,
      "/api/company/current-profile",
      "/api/auth/device/token",
    ])
  } finally {
    await server.stop()
  }
})

test("Hono の呼び出し側が本文を読み取る間に中断したときは、その理由を保つ", async () => {
  const client = await createClient("https://base.example.test")
  const controller = new AbortController()
  const reason = new Error("cancelled by caller")
  const response = new Response(null, { status: 403 })
  vi.spyOn(response, "text").mockImplementation(async () => {
    controller.abort(reason)
    throw new TypeError("body interrupted")
  })
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(response)
  try {
    await expect(
      client.company["current-profile"].$get({}, { init: { signal: controller.signal } }),
    ).rejects.toBe(reason)
  } finally {
    fetch.mockRestore()
  }
})
