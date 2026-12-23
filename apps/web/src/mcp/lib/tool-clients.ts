import { AsyncLocalStorage } from "node:async_hooks"
import type { ToolClient } from "@/mcp/lib/tool-client"

/** 要求ごとのAPIを呼ぶ手段。並行する要求の資格を混ぜない。 */
export const clients = new AsyncLocalStorage<ToolClient>()
