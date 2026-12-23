import type { RequestOptions } from "@/mcp/lib/request-options"

/** ツールがAPIを呼ぶ手段。リモートMCPは要求の資格で、手元のMCPは保存した接続先で送る。 */
export type ToolClient = {
  origin: string
  send(path: string, options: RequestOptions): Promise<Response>
  download?: (response: Response, output: string) => Promise<unknown>
}
