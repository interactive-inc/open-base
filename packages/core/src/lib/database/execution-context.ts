import { RevisionStore, type RevisionPort } from "@open-base/core/lib/d1/revision-store"
import type { RevisionAccess } from "@open-base/core/lib/d1/catalog-storage"
import { drizzle } from "drizzle-orm/d1"
import type { DrizzleD1Database } from "drizzle-orm/d1"

type SystemDrizzleDatabase = DrizzleD1Database

/** System Infrastructureが利用できる、relation queryを除いたDrizzle操作。 */

export type SystemDatabase = Pick<
  SystemDrizzleDatabase,
  "batch" | "delete" | "insert" | "select" | "update"
>

export type SystemDatabaseContext = Readonly<{
  var: Readonly<{ database: SystemDatabase }>
}>

export type SystemD1Context = Readonly<{
  env: Readonly<{ DB: D1Database }>
}>

export type SystemClockContext = Readonly<{
  var: Readonly<{ now: () => Date }>
}>

/** 全業務の共通実行環境。HTTPではリクエストの同じDB接続をそのまま使う。 */
export type Context = SystemD1Context &
  SystemDatabaseContext &
  Readonly<{
    env: Readonly<{ COMPANY_TIME_ZONE?: string; NOW?: string }>
    var: Readonly<{
      revisions: RevisionPort
      wallTime: () => number
      uuid: () => string
      now: () => Date
      auditContext?: Readonly<{
        requestId: string
        clientName: "web" | "cli" | "api" | "system"
        clientIp: string | null
        externalRequestId: string | null
      }>
    }>
  }>

/** 認可済みの操作だけに閲覧・保存の権限を渡す。元のリクエストや他の操作には共有しない。 */
export function withRevisionAccess<T extends RevisionAccess>(c: Context, access: T): Context {
  return { env: c.env, var: { ...c.var, revisions: c.var.revisions.forActor(access) } }
}

function hasExecutionContext(source: SystemD1Context): source is Context {
  if (!("var" in source)) return false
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
  if (hasExecutionContext(request)) return request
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

/** 同じバッチで保存する照合や書き込み。Application では実行せず Repository に渡す。 */
export type WriteEffect = D1PreparedStatement
