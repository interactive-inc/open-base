import { afterAll, beforeAll, expect, vi, test } from "vitest"
import { mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { app } from "@/app/index"

const originalConfig = process.env.BASE_CONFIG_DIR
const directory = mkdtempSync(join(tmpdir(), "collection-cli-"))
beforeAll(() => {
  process.env.BASE_CONFIG_DIR = directory
})
afterAll(() => {
  if (originalConfig === undefined) {
    delete process.env.BASE_CONFIG_DIR
  } else {
    process.env.BASE_CONFIG_DIR = originalConfig
  }
  rmSync(directory, { recursive: true, force: true })
})
function request(path: string, body: unknown) {
  return app.request(path, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}
function capture(response: () => Response = () => Response.json({ ok: true })) {
  const requests: Request[] = []
  const interception = vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(
      async (input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]) => {
        requests.push(
          input instanceof Request ? new Request(input, init) : new Request(String(input), init),
        )
        return response()
      },
    )
  return { requests, interception }
}
test("現場アプリの全操作で同じHTTP入口にJSONを渡し、高リスク操作だけに再認証を付ける", async () => {
  const path = join(directory, "input.json")
  const command = { appId: "library", commandId: "sample" }
  writeFileSync(path, JSON.stringify(command))
  const captured = capture()
  try {
    for (const action of ["change", "search", "inspect", "grants", "exceptions"]) {
      const elevated = ["grants", "exceptions"].includes(action)
      const flags = elevated ? { "step-up": "b".repeat(64) } : {}
      const response = await request("/collection/" + action, { data: path, ...flags })
      expect(response.status).toBe(200)
      const req = captured.requests.at(-1)!
      expect(new URL(req.url).pathname).toBe(
        "/api/app/collections" + (action === "change" ? "" : "/" + action),
      )
      expect(req.headers.get("x-system-step-up")).toBe(elevated ? "b".repeat(64) : null)
      expect(await req.json()).toEqual(command)
    }
    for (const action of ["grants", "exceptions", "unknown"]) {
      expect((await request("/collection/" + action, { data: path })).status).toBe(400)
    }
    expect(captured.requests).toHaveLength(5)
  } finally {
    captured.interception.mockRestore()
  }
})
