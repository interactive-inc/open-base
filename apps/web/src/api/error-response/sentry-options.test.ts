import { afterEach, expect, test, vi } from "vitest"
import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { withSentry } from "@sentry/cloudflare"
import { Hono } from "hono"
import { handleApiError } from "@/api/error-response/handle-api-error"
import { toReportedEvent } from "@/api/error-response/to-reported-event"
import { sentryOptions } from "@/api/error-response/sentry-options"

afterEach(() => {
  vi.restoreAllMocks()
  // SDK は接続を実行環境ごとに使い回すので、テストごとに作り直す。
  Reflect.deleteProperty(globalThis, "__SENTRY_CLOUDFLARE_CLIENT__")
})

type Env = { SENTRY_DSN?: string }
const DSN = "https://public@errors.example.com/1"

/** 公開の入口と同じ包み方で要求を通し、外へ出た送信の本文を集める。 */
async function run(env: Env, error: Error, send = async () => new Response("{}")) {
  vi.spyOn(console, "error").mockImplementation(() => {})
  const sent: string[] = []
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
    sent.push(
      typeof init?.body === "string"
        ? init.body
        : new TextDecoder().decode(init?.body as Uint8Array),
    )
    return send()
  })
  const app = new Hono<{ Bindings: Env }>()
  app.post("/orders/:id", () => {
    throw error
  })
  app.onError(handleApiError)
  const pending: Promise<unknown>[] = []
  const context = {
    waitUntil: (promise: Promise<unknown>) => void pending.push(promise),
    passThroughOnException: () => {},
    props: {},
  }
  const worker = withSentry(sentryOptions, {
    fetch: (request: Request, bindings: Env, execution: ExecutionContext) =>
      app.fetch(request, bindings, execution),
  })
  const response = await worker.fetch(
    new Request("https://base.example.com/orders/alex?q=private-query", {
      method: "POST",
      headers: {
        cookie: "session=private-cookie",
        authorization: "Bearer private-credential",
        "cf-connecting-ip": "192.0.2.10",
        "user-agent": "private-agent",
      },
      body: "private-body",
    }),
    env,
    context as unknown as ExecutionContext,
  )
  await response.text()
  while (pending.length > 0) {
    await Promise.all(pending.splice(0))
  }
  return { response, sent }
}

test("5xxの場所と識別子と原因を送り、本文、入力値、要求の内容は送らない", async () => {
  const cause = new Error("D1_ERROR: UNIQUE constraint failed: people.email: you@example.com")
  const error = new UnavailableError("private-message", "order_unavailable", { cause })
  const { response, sent } = await run({ SENTRY_DSN: DSN }, error)
  expect(response.status).toBe(503)
  expect(sent).toHaveLength(1)
  const event = JSON.parse(sent[0]?.trim().split("\n").at(-1) ?? "")
  expect(event.tags).toMatchObject({
    route: "/orders/:id",
    method: "POST",
    status: 503,
    d1_failure: "unique_constraint",
  })
  expect(event.exception.values).toMatchObject([
    { type: "Error", value: "UNIQUE constraint failed: people.email" },
    { value: "order_unavailable" },
  ])
  expect(event.exception.values[1].stacktrace.frames.at(-1).filename).toContain("sentry-options")
  expect(event.sdk.settings).toEqual({ infer_ip: "never" })
  expect(event).not.toHaveProperty("request")
  expect(event).not.toHaveProperty("user")
  expect(sent[0]).not.toMatch(/private-|you@example\.com|192\.0\.2|alex/)
})

test("4xxと、DSNの無い配備では何も送らない", async () => {
  expect((await run({ SENTRY_DSN: DSN }, new ConflictError("order_changed"))).sent).toEqual([])
  vi.restoreAllMocks()
  Reflect.deleteProperty(globalThis, "__SENTRY_CLOUDFLARE_CLIENT__")
  const silent = await run({}, new Error("x"))
  expect(silent.response.status).toBe(500)
  expect(silent.sent).toEqual([])
})

test("送信に失敗しても応答を変えない", async () => {
  const { response, sent } = await run({ SENTRY_DSN: DSN }, new Error("x"), () =>
    Promise.reject(new Error("down")),
  )
  expect(sent).toHaveLength(1)
  expect(response.status).toBe(500)
})

test("同じ失敗が続いても、要求ごとに送る", async () => {
  const error = () => new UnavailableError("order_unavailable")
  expect((await run({ SENTRY_DSN: DSN }, error())).sent).toHaveLength(1)
  vi.restoreAllMocks()
  expect((await run({ SENTRY_DSN: DSN }, error())).sent).toHaveLength(1)
})

test("データベースの失敗には原因から求めた区分だけを付ける", () => {
  const event = { type: undefined, tags: { d1_failure: "private-value" } }
  const failure = new Error("Failed query: select ?\nparams: private-input", {
    cause: new Error("D1 DB is overloaded"),
  })
  const reported = toReportedEvent(event, { originalException: failure })
  expect(reported.tags).toEqual({ d1_failure: "overloaded" })
  expect(JSON.stringify(reported)).not.toMatch(/private-|select|params|D1 DB/)
  expect(
    toReportedEvent(event, { originalException: new Error("Network connection lost") }).tags,
  ).toEqual({})
})

test("障害転送の例外名、符号、ファイル名、関数名からも個人番号の候補を外す", async () => {
  const sample = "1234" + "5678" + "9018"
  const error = new Error("failure_" + sample)
  error.name = "Error_" + sample
  error.stack = "Error\n    at " + sample + " (worker.js:1:2)"
  const { sent } = await run({ SENTRY_DSN: DSN }, error)
  expect(sent).toHaveLength(1)
  expect(sent[0]).not.toContain(sample)
})
