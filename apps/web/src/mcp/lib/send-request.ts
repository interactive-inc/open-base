import { readErrorBody } from "@/lib/read-error-body"
import { type RequestOptions } from "@/mcp/lib/request-options"
import { currentClient } from "@/mcp/lib/current-client"

export async function sendRequest(path: string, options: RequestOptions) {
  const res = await currentClient().send(path, options)
  if (res.ok) {
    return res
  }

  // セッションの延長はサーバーが行う。本文を破棄できなくても再送はしない。
  if (res.status === 401) {
    try {
      await res.body?.cancel()
    } catch (error) {
      if (error instanceof Error && error.name === "AbortError") {
        throw error
      }
    }
    throw new Error("API 401: セッションが切れています。base login でログインし直してください")
  }

  const text = await readErrorBody(res)
  const unreadable = "応答本文を読み取れませんでした"
  if (
    text === null ||
    text === "" ||
    !res.headers.get("content-type")?.includes("application/json")
  ) {
    throw new Error(`API ${res.status}: ${text ?? unreadable}`)
  }

  // 不完全な JSON の断片をエラーに含めない。
  let body: string
  try {
    body = JSON.stringify(JSON.parse(text))
  } catch {
    body = unreadable
  }
  throw new Error(`API ${res.status}: ${body}`)
}
