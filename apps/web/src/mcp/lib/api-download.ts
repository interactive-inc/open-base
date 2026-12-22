import { type RequestOptions, currentClient } from "@/mcp/lib/api-client"
import { sendRequest } from "@/mcp/lib/send-request"

export async function apiDownload(path: string, output: string, options: RequestOptions) {
  const download = currentClient().download
  if (!download) {
    throw new Error("Local file access is unavailable")
  }
  return download(await sendRequest(path, options), output)
}
