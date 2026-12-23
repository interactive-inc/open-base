import { apiUrl } from "./api-url"
import type { RequestOptions } from "@/mcp/lib/request-options"

export function buildRequest(
  path: string,
  options: RequestOptions,
  baseUrl: string,
  token: string | null,
) {
  const url = apiUrl(path, baseUrl)

  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== null && value !== undefined && value !== "") {
      url.searchParams.set(key, String(value))
    }
  }

  const headers: Record<string, string> = {}
  if (options.idempotencyKey !== undefined) {
    headers["Idempotency-Key"] = options.idempotencyKey
  }
  if (options.organizationId !== undefined) {
    headers["x-company-organization-id"] = options.organizationId
  }
  if (options.ifMatch !== undefined) {
    headers["if-match"] = options.ifMatch
  }
  if (options.stepUpToken !== undefined) {
    headers["x-system-step-up"] = options.stepUpToken
  }

  if (token !== null) {
    headers.Authorization = `Bearer ${token}`
  }

  if (options.json !== undefined) {
    headers["content-type"] = "application/json"
  }

  return new Request(url.toString(), {
    method: options.method ?? "GET",
    headers,
    body: options.json !== undefined ? JSON.stringify(options.json) : undefined,
    signal: AbortSignal.timeout(15_000),
  })
}
