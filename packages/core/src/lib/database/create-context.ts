import type { D1Connection } from "@open-base/core/lib/d1/d1-connection"
import { RevisionStore } from "@open-base/core/lib/d1/revision-store"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemD1Context } from "@open-base/core/lib/database/system-d1-context"
import { drizzle } from "drizzle-orm/d1"

/** D1の接続と、入口が既に決めた実行環境の一部。 */
type Source = SystemD1Context & Readonly<{ var?: Readonly<Partial<Context["var"]>> }>

function hasExecutionContext(source: Source): source is Context {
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

/**
 * リクエストの実行環境を引き継ぐ。D1だけを持つバッチやテストの入口でのみ接続を組み立てる。
 * 組み立てるときも、入口が決めた監査の情報は落とさない。
 */
export function createContext(source: Source, now?: () => Date): Context
export function createContext(db: D1Connection, now?: () => Date): Context
export function createContext(
  source: Source | D1Connection,
  now: () => Date = () => new Date(),
): Context {
  const request: Source = "env" in source ? source : { env: { DB: source } }
  if (hasExecutionContext(request)) {
    return request
  }
  const db = request.env.DB
  return {
    env: request.env,
    var: {
      // Drizzleの型は束縛の全体を求めるが、使うのは prepare と batch だけなので、ここだけで型を合わせる。
      database: drizzle(db as D1Database),
      revisions: new RevisionStore(db),
      wallTime: () => Date.now(),
      uuid: () => crypto.randomUUID(),
      now,
      auditContext: request.var?.auditContext,
    },
  }
}
