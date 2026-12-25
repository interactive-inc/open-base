import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js"
import { createToolServer } from "../server"
import { clients } from "./tool-clients"
import { type ToolClient } from "./tool-client"

// 登録時のツール選択と、標準入力から届く各要求で同じクライアントを使う。
// 手元で動かす入口は配備の設定を持たないので、止めた機能の道具も出す。呼ぶとAPIが404で断る。
export async function connectStdio(client: ToolClient, upload?: (path: string) => Promise<string>) {
  const transport = new StdioServerTransport()
  await clients.run(client, () =>
    createToolServer({ disabledFeatures: new Set(), uploadAttachment: upload }).connect(transport),
  )
  const receive = transport.onmessage!
  transport.onmessage = (...args) => clients.run(client, () => receive(...args))
}
