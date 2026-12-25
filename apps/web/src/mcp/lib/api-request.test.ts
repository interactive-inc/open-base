import { expect, test } from "vitest"
import { apiRequest } from "@/mcp/lib/api-request"
import { clients } from "@/mcp/lib/tool-clients"

test("ファイルの本体は、読まずに捨てて断る", async () => {
  let read = 0
  let isCancelled = false
  const body = new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        read += 1
        controller.enqueue(new Uint8Array(1))
        controller.close()
      },
      cancel() {
        isCancelled = true
      },
    },
    { highWaterMark: 0 },
  )
  const client = {
    origin: "https://base.localhost",
    send: async () =>
      new Response(body, { headers: { "content-type": "application/octet-stream" } }),
  }

  await expect(
    clients.run(client, () => apiRequest("/system/attachments/example")),
  ).rejects.toThrow("ファイルの本体は会話に載せません")
  expect({ read, isCancelled }).toEqual({ read: 0, isCancelled: true })
})
