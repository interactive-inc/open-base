import { WorkerErrorReporting } from "@open-base/core/lib/worker-error-reporting"
import { expect, test } from "vitest"

const reporting = new WorkerErrorReporting()

test("送信先や要求の情報を持たず、計測と入力を収集しない", () => {
  const settings = reporting.options()
  expect(settings.beforeSendTransaction()).toBeNull()
  expect(settings).toMatchObject({
    defaultIntegrations: false,
    maxBreadcrumbs: 0,
    sendClientReports: false,
    traceLifecycle: "static",
  })
  expect(settings.dataCollection).toEqual({
    userInfo: false,
    cookies: false,
    httpHeaders: false,
    httpBodies: [],
    urlQueryParams: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    mcp: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    stackFrameVariables: false,
    frameContextLines: 0,
  })
  settings.dataCollection.mcp.inputs = true
  expect(reporting.options().dataCollection.mcp.inputs).toBe(false)
})

test("例外の呼び出し位置を残し、フレームの変数やソースは取り込まない", () => {
  const position = { filename: "worker.js", function: "run", lineno: 3, colno: 4, in_app: true }
  const extra = {
    ...position,
    vars: { name: "input" },
    context_line: "code",
    pre_context: ["before"],
    post_context: ["after"],
    future: true,
  }
  expect(reporting.frames([extra])).toEqual([position])
  expect(reporting.frames(undefined)).toBeUndefined()
})
