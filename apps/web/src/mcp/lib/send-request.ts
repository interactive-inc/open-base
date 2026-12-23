import { type RequestOptions } from "@/mcp/lib/request-options"
import { currentClient } from "@/mcp/lib/current-client"

export async function sendRequest(path: string, options: RequestOptions) {
  const res = await currentClient().send(path, options)
  // セッションの延長はサーバーが行う。切れたセッションはCLIでログインし直してもらう。
  if (res.status === 401) {
    await res.body?.cancel()
    throw new Error("API 401: セッションが切れています。base login でログインし直してください")
  }

  if (res.ok === false) {
    const contentType = res.headers.get("content-type") ?? ""
    const body = contentType.includes("application/json")
      ? JSON.stringify(await res.json())
      : await res.text()

    throw new Error(`API ${res.status}: ${body}`)
  }

  return res
}
