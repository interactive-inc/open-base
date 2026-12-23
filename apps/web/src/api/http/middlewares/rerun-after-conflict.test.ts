import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { Hono } from "hono"
import { describe, expect, test } from "vitest"
import { rerunAfterConflict } from "@/api/http/middlewares/rerun-after-conflict"
import { toHttpException } from "@/lib/to-http-exception"

/** 実行のたびに `outcomes` を順に使う入口。`Error` は投げ、数はその状態の応答にする。 */
function fixture(outcomes: readonly (Error | number)[]) {
  let runs = 0
  const app = new Hono()
  app.all("/", async (c) => {
    const response = await rerunAfterConflict(c, () => {
      const outcome = outcomes[runs]
      runs += 1
      if (outcome instanceof Error) {
        throw outcome
      }
      return new Response(null, { status: outcome ?? 200 })
    })
    return response as Response
  })
  const send = async (method = "POST", headers: Record<string, string> = {}) =>
    (await app.request("/", { method, headers })).status
  return { send, runs: () => runs }
}

const conflict = toHttpException(new ConflictError("catalog_write_conflict"))
const key = { "Idempotency-Key": crypto.randomUUID() }

describe("断られた書き込みの実行し直し", () => {
  test.each([
    ["変換した失敗", conflict],
    ["変換前の失敗", new ConflictError("a")],
    ["応答", 409],
  ])("409の%sは、もう一度だけ実行して、その結果を返す", async (_name, refused) => {
    const settled = fixture([refused, 200])
    expect(await settled.send()).toBe(200)
    expect(settled.runs()).toBe(2)
    const repeated = fixture([refused, 409, 200])
    expect(await repeated.send()).toBe(409)
    expect(repeated.runs()).toBe(2)
  })

  test("冪等キーが無ければ409だけ、あれば422と5xxも実行し直す", async () => {
    const unavailable = toHttpException(new UnavailableError("a"))
    const plain = fixture([unavailable, 200])
    expect(await plain.send()).toBe(503)
    expect(plain.runs()).toBe(1)
    const keyed = fixture([unavailable, 200])
    expect(await keyed.send("POST", key)).toBe(200)
    expect(keyed.runs()).toBe(2)
  })

  test("成功、入力の誤り、断った記録を残す403と404、読み取りは実行し直さない", async () => {
    for (const status of [200, 400, 403, 404]) {
      const settled = fixture([status, 500])
      expect(await settled.send("POST", key)).toBe(status)
      expect(settled.runs()).toBe(1)
    }
    const read = fixture([409, 200])
    expect(await read.send("GET", key)).toBe(409)
    expect(read.runs()).toBe(1)
  })
})
