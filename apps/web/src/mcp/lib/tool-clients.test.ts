import { serveTestHttp } from "../../../../../scripts/test-http"
import { afterAll, beforeAll, expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { localClient } from "../tests/support/local-client"
import { uploadAttachment } from "../tests/support/upload-attachment"
import { clients } from "./tool-clients"
import { apiRequest } from "./api-request"

let directory = ""
let server: Awaited<ReturnType<typeof serveTestHttp>> | undefined
const paths: string[] = []
let attachmentId: unknown

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), "base-mcp-"))
  server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      if (request.method === "GET") {
        paths.push(new URL(request.url).pathname)
      }
      if (request.headers.get("authorization") !== "Bearer cli-session") {
        return Response.json({ error: "unauthorized" }, { status: 401 })
      }
      if (new URL(request.url).pathname === "/api/system/attachments") {
        await request.arrayBuffer()
        return Response.json({ id: attachmentId })
      }
      return Response.json({ ok: true })
    },
  })
  const baseUrl = `http://127.0.0.1:${server.port}`
  process.env.BASE_API = baseUrl
  process.env.BASE_CONFIG_DIR = directory
  await writeFile(
    join(directory, "settings.json"),
    JSON.stringify({
      endpoints: { [baseUrl]: { accessToken: "cli-session", refreshToken: "" } },
    }),
  )
})

afterAll(async () => {
  await server?.stop()
  await rm(directory, { recursive: true, force: true })
})

test("CLIのログインで保存したセッションtokenで /api を呼ぶ", async () => {
  const results = await clients.run(localClient, () =>
    Promise.all([
      apiRequest<{ ok: boolean }>("/employees"),
      apiRequest<{ ok: boolean }>("/accounts"),
    ]),
  )
  expect(results).toEqual([{ ok: true }, { ok: true }])
  expect(paths.toSorted()).toEqual(["/api/accounts", "/api/employees"])
})

test("試験用の添付送信でも不正な識別子や応答の断片を結果に含めない", async () => {
  const file = join(directory, "example.txt")
  await writeFile(file, "example")
  for (const invalid of [null, 1, {}, ["private"], "private"]) {
    attachmentId = invalid
    await expect(uploadAttachment(file)).rejects.toThrow("添付の応答に有効な ID がありません")
  }
  const id = crypto.randomUUID()
  attachmentId = id
  expect(await uploadAttachment(file)).toBe(id)
})
