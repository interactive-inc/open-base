import type { DrizzleD1Database } from "drizzle-orm/d1"

/** relation query を除いた Drizzle の操作。 */
export type SystemDatabase = Pick<
  DrizzleD1Database,
  "batch" | "delete" | "insert" | "select" | "update"
>
