import { AsyncLocalStorage } from "node:async_hooks"
import { apiUrl } from "./api-url"

export type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"
  query?: Record<string, string | number | boolean | null | undefined>
  idempotencyKey?: string
  /** Companyの正本を扱う経路が要求する会社ID。`x-company-organization-id` で送る。 */
  organizationId?: string
  /** 読んだ版を前提に書く経路の期待版。`if-match` で送る。 */
  ifMatch?: string
  /** 人がCLIの `base step-up` で取った短命の再認証トークン。`x-system-step-up` で送る。 */
  stepUpToken?: string
  json?: unknown
}

export type ToolClient = {
  origin: string
  send(path: string, options: RequestOptions): Promise<Response>
  download?: (response: Response, output: string) => Promise<unknown>
}
export const clients = new AsyncLocalStorage<ToolClient>()
function client() {
  const current = clients.getStore()
  if (!current) throw new Error("Missing request context")
  return current
}
export function resolveBaseUrl() {
  return client().origin
}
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
  if (options.idempotencyKey !== undefined) headers["Idempotency-Key"] = options.idempotencyKey
  if (options.organizationId !== undefined)
    headers["x-company-organization-id"] = options.organizationId
  if (options.ifMatch !== undefined) headers["if-match"] = options.ifMatch
  if (options.stepUpToken !== undefined) headers["x-system-step-up"] = options.stepUpToken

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
async function send(path: string, options: RequestOptions) {
  const res = await client().send(path, options)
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

export async function apiDownload(path: string, output: string, options: RequestOptions) {
  const download = client().download
  if (!download) throw new Error("Local file access is unavailable")
  return download(await send(path, options), output)
}
export async function apiRequest<T = unknown>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const res = await send(path, options)

  const contentType = res.headers.get("content-type") ?? ""

  if (contentType.includes("application/json")) {
    return (await res.json()) as T
  }

  return (await res.text()) as T
}
