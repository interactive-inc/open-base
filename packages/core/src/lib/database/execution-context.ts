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
