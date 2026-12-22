import { AsyncLocalStorage } from "node:async_hooks"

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

export function currentClient() {
  const current = clients.getStore()
  if (!current) {
    throw new Error("Missing request context")
  }
  return current
}
