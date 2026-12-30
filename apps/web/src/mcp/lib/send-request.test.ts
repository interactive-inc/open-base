import { serveTestHttp } from "../../../../../scripts/test-http"
import { apiRequest } from "@/mcp/lib/api-request"
import { clients } from "@/mcp/lib/tool-clients"
import { expect, test, vi } from "vitest"

const origin = "https://base.localhost"

function request(response: Response) {
  return clients.run({ origin, send: async () => response }, () => apiRequest("/example"))
}

test.each([
  [429, "text/plain"],
  [503, "application/json"],
] as const)("HTTP %i の gzip 本文を読めなくてもステータスを返す", async (status, contentType) => {
  const server = await serveTestHttp({
    port: 0,
    fetch: () =>
      new Response("invalid gzip", {
        status,
        headers: { "content-type": contentType, "content-encoding": "gzip" },
      }),
  })

  try {
    const response = await fetch(server.url)
    expect(response.status).toBe(status)
    await expect(request(response)).rejects.toEqual(
      new Error(`API ${status}: 応答本文を読み取れませんでした`),
    )
  } finally {
    await server.stop()
  }
})

test("読めた本文と空の本文はそのまま返し、不正な JSON の断片は返さない", async () => {
  const json = (body: string) =>
    new Response(body, { status: 422, headers: { "content-type": "application/json" } })

  await expect(request(json('{ "error": "invalid" }'))).rejects.toEqual(
    new Error('API 422: {"error":"invalid"}'),
  )
  await expect(request(new Response("denied", { status: 403 }))).rejects.toEqual(
    new Error("API 403: denied"),
  )
  await expect(request(new Response(null, { status: 403 }))).rejects.toEqual(new Error("API 403: "))
  await expect(request(json(""))).rejects.toEqual(new Error("API 422: "))
  await expect(request(json('{"private":"partial'))).rejects.toEqual(
    new Error("API 422: 応答本文を読み取れませんでした"),
  )
})

test("401 は本文の破棄に失敗しても再送せず、再ログインを案内する", async () => {
  const body = new ReadableStream<Uint8Array>({
    cancel() {
      throw new Error("private transport details")
    },
  })
  const send = vi.fn(async () => new Response(body, { status: 401 }))

  await expect(clients.run({ origin, send }, () => apiRequest("/example"))).rejects.toEqual(
    new Error("API 401: セッションが切れています。base login でログインし直してください"),
  )
  expect(send).toHaveBeenCalledTimes(1)
})

test("呼び出し元による中断と成功応答の読取失敗は元の例外を保つ", async () => {
  const broken = (status: number, error: Error) =>
    new Response(new ReadableStream<Uint8Array>({ start: (stream) => stream.error(error) }), {
      status,
    })
  const aborted = new DOMException("cancelled", "AbortError")
  const failed = new Error("failed")

  await expect(request(broken(401, aborted))).rejects.toBe(aborted)
  await expect(request(broken(503, aborted))).rejects.toBe(aborted)
  await expect(request(broken(200, failed))).rejects.toBe(failed)
  await expect(request(broken(503, new Error("private transport details")))).rejects.toEqual(
    new Error("API 503: 応答本文を読み取れませんでした"),
  )
})

test("応答を受け取る前の送信失敗は置き換えない", async () => {
  const failed = new TypeError("fetch failed")
  const send = async () => {
    throw failed
  }

  await expect(clients.run({ origin, send }, () => apiRequest("/example"))).rejects.toBe(failed)
})
