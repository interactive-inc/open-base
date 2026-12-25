import type { RequestOptions } from "@/mcp/lib/request-options"
import { sendRequest } from "@/mcp/lib/send-request"

export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const res = await sendRequest(path, options)

  const contentType = res.headers.get("content-type") ?? ""

  if (contentType.includes("application/json")) {
    return (await res.json()) as T
  }

  // ファイルの本体は大きさに上限が無く、文字にして返すとメモリに収まらない。
  if (contentType.includes("application/octet-stream")) {
    await res.body?.cancel()
    throw new Error(
      "ファイルの本体は会話に載せません。APIから直接受け取り、ファイルに保存してください",
    )
  }

  return (await res.text()) as T
}
