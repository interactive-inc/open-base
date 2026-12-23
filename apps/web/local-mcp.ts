import { SettingsFile } from "../cli/lib/config/settings-file"
import { buildRequest } from "./src/mcp/lib/build-request"
import type { ToolClient } from "./src/mcp/lib/tool-client"
import { connectStdio } from "./src/mcp/lib/stdio"

const origin = "https://base.localhost"
const settings = new SettingsFile()
const local: ToolClient = {
  origin,
  async send(path, options) {
    const { token } = await settings.tokensFor(origin)
    if (!token) {
      return new Response(null, { status: 401 })
    }
    const request = buildRequest(path, options, origin, token)
    if (!request.url.startsWith(origin + "/api/")) {
      throw new Error("Invalid local API path")
    }
    return fetch(request, {
      redirect: "error",
    })
  },
}

await connectStdio(local)
