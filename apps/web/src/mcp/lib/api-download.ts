import { type RequestOptions } from "@/mcp/lib/request-options"
import { currentClient } from "@/mcp/lib/current-client"
import { sendRequest } from "@/mcp/lib/send-request"

export async function apiDownload(path: string, output: string, options: RequestOptions) {
  const download = currentClient().download
  if (!download) {
    throw new Error("Local file access is unavailable")
  }
  return download(await sendRequest(path, options), output)
}
