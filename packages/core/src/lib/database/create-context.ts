import { RevisionStore } from "@open-base/core/lib/d1/revision-store"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { drizzle } from "drizzle-orm/d1"

function hasExecutionContext(source: SystemD1Context): source is Context {
  if (!("var" in source)) {
    return false
  }
  const variables = source.var
  return (
    typeof variables === "object" &&
    variables !== null &&
    "database" in variables &&
    "revisions" in variables &&
    "wallTime" in variables &&
    typeof variables.wallTime === "function" &&
    "uuid" in variables &&
    typeof variables.uuid === "function" &&
    "now" in variables &&
    typeof variables.now === "function"
  )
}

/** リクエストの実行環境を引き継ぐ。D1だけを持つバッチやテストの入口でのみ接続を組み立てる。 */
export function createContext<T extends SystemD1Context>(source: T, now?: () => Date): Context
export function createContext(db: D1Database, now?: () => Date): Context
export function createContext(
  source: SystemD1Context | D1Database,
  now: () => Date = () => new Date(),
): Context {
  const request = "env" in source ? source : { env: { DB: source } }
  if (hasExecutionContext(request)) {
    return request
  }
  const db = request.env.DB
  return {
    env: request.env,
    var: {
      database: drizzle(db),
      revisions: new RevisionStore(db),
      wallTime: () => Date.now(),
      uuid: () => crypto.randomUUID(),
      now,
    },
  }
}
