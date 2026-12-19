import { describe, expect, test } from "vitest"
import { Hono } from "hono"
import { GET } from "@/routes/system.health"

describe("versioned System health route", () => {
  test("runtime bindingなしでversioned contractの稼働状態を返す", async () => {
    const app = new Hono().get("/system/health", ...GET)

    const response = await app.request("/system/health")

    expect(response.status).toBe(200)
    expect(await response.text()).toBe('{"status":"ok"}')
  })
})
