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

  return (await res.text()) as T
}
