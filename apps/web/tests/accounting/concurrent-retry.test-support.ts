import { expect, vi } from "vitest"
import { interruptLocalD1 } from "@tests/system/interrupt-local-d1.test-support"

/** 同じ要求が保存の準備中にもう一度届き、後着の方が先に完了する。両方が同じ版を返さなければならない。 */
export async function concurrentRetry(
  env: { DB: D1Database },
  operation: { execute: (input: never) => Promise<unknown> },
  before: RegExp,
  send: () => Promise<Response>,
) {
  const execute = vi.spyOn(operation, "execute")
  const db = env.DB
  let completed: unknown
  env.DB = interruptLocalD1(db, before, async () => {
    const retry = await send()
    expect(retry.status, await retry.clone().text()).toBe(200)
    completed = await retry.json()
  })
  try {
    const response = await send()
    expect(completed).toBeDefined()
    expect(response.status, await response.clone().text()).toBe(200)
    expect(await response.clone().json()).toEqual(completed)
    // HTTP の競合時の再実行がなくても、基盤だけで二つの要求に答える。
    expect(await Promise.all(execute.mock.results.map((result) => result.value))).toEqual([
      completed,
      completed,
    ])
    return response
  } finally {
    execute.mockRestore()
    env.DB = db
  }
}
