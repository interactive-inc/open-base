import { afterEach, expect, test, vi } from "vitest"
import { Hono } from "hono"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { toHttpException } from "@/lib/http/to-http-exception"

afterEach(() => vi.restoreAllMocks())

async function respond(
  error: Error,
  reporter?: { fetch(request: Request): Promise<Response> },
  waitUntil: (promise: Promise<unknown>) => void = () => {},
) {
  const log = vi.spyOn(console, "error").mockImplementation(() => {})
  const app = new Hono<{ Variables: { auditContext: { requestId: string } } }>()
  app.use(async (c, next) => {
    c.set("auditContext", { requestId: "request-1" })
    await next()
  })
  app.get("/orders/:id", () => {
    throw error
  })
  app.onError(handleApiError)
  const response = await app.request(
    "/orders/alex",
    {},
    { ERROR_REPORTER: reporter },
    { waitUntil, passThroughOnException: () => {}, props: {} },
  )
  const lines = log.mock.calls.map((call) => String(call[0]))
  return { response, lines, body: await response.json() }
}

test("想定外の例外は発生場所と原因を記録し、本文と入力値は記録も応答もしない", async () => {
  const cause = new Error("D1_ERROR: UNIQUE constraint failed: people.email: you@example.com")
  const result = await respond(new Error("secret of you@example.com\nsecond line", { cause }))
  expect(result.response.status).toBe(500)
  expect(result.body).toEqual({ error: "internal server error", request_id: "request-1" })
  expect(result.lines).toHaveLength(1)
  const record = JSON.parse(result.lines[0] ?? "")
  expect(record).toMatchObject({
    kind: "unhandled",
    method: "GET",
    route: "/orders/:id",
    status: 500,
    request_id: "request-1",
    errors: [
      { name: "Error", code: null, detail: null },
      { name: "Error", detail: "UNIQUE constraint failed: people.email" },
    ],
  })
  expect(record.errors[0].frames[0]).toContain("handle-api-error.test")
  expect(result.lines[0]).not.toMatch(/you@example\.com|secret|second line|alex/)
})

test("検証に反した項目の場所と理由だけを記録する", async () => {
  const parsed = z.object({ lines: z.array(z.object({ amount: z.number() })) }).safeParse({
    lines: [{ amount: "private" }],
  })
  if (parsed.success) throw new Error("unexpected")
  const result = await respond(parsed.error)
  expect(JSON.parse(result.lines[0] ?? "").errors[0]).toMatchObject({
    name: "ZodError",
    detail: "lines.0.amount:invalid_type",
  })
})

test("5xxは直接投げたものも記録し、4xxは識別子を返して記録しない", async () => {
  const direct = await respond(new HTTPException(503, { message: "invoice_journal_unavailable" }))
  expect(direct.body).toEqual({ error: "invoice_journal_unavailable", request_id: "request-1" })
  expect(JSON.parse(direct.lines[0] ?? "").errors[0].code).toBe("invoice_journal_unavailable")
  vi.restoreAllMocks()
  const conflict = await respond(toHttpException(new ConflictError("invalid_order_transition")))
  expect(conflict.response.status).toBe(409)
  expect(conflict.body).toEqual({
    error: "invalid_order_transition",
    code: "invalid_order_transition",
  })
  expect(conflict.lines).toEqual([])
  const thrown = await respond(new ConflictError("invalid_order_transition"))
  expect(thrown.response.status).toBe(409)
})

test("収集先へ同じ内容を渡し、渡せなくても応答を変えない", async () => {
  const sent: string[] = []
  const pending: Promise<unknown>[] = []
  const result = await respond(
    new UnavailableError("authorization_unavailable"),
    {
      fetch: async (request) => {
        sent.push(await request.text())
        return new Response(null, { status: 204 })
      },
    },
    (promise) => pending.push(promise),
  )
  await Promise.all(pending)
  expect(sent).toEqual(result.lines)
  vi.restoreAllMocks()
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {})
  const failed = await respond(
    new Error("x"),
    { fetch: () => Promise.reject(new Error("down")) },
    (promise) => pending.push(promise),
  )
  await Promise.all(pending)
  expect(failed.response.status).toBe(500)
  expect(warn).toHaveBeenCalledWith('{"event":"error_report_failed"}')
})
