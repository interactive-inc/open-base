import { AsyncLocalStorage } from "node:async_hooks"

/** 外部の入力値を採用せず、接続を受け付けた処理が設定する。 */
export const requestChannel = new AsyncLocalStorage<"mcp" | "connector">()
