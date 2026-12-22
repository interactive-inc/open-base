import { serve } from "@hono/node-server"
import { once } from "node:events"

export async function serveTestHttp(options: {
  port: number
  hostname?: string
  fetch: (request: Request) => Response | Promise<Response>
}) {
  const hostname = options.hostname ?? "127.0.0.1"
  const server = serve({ ...options, hostname })
  await once(server, "listening")
  const address = server.address()
  if (!address || typeof address === "string") {
    throw new Error("Missing test port")
  }
  return {
    port: address.port,
    url: new URL(`http://${hostname}:${address.port}`),
    async stop() {
      const closed = once(server, "close")
      server.close()
      await closed
    },
  }
}
