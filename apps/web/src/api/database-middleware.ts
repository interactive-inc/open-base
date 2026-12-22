import { RevisionStore } from "@open-base/core/lib/d1/revision-store"
import { factory } from "@/api/http/factory"
import { schema } from "@open-base/core/database/schema"
import { drizzle } from "drizzle-orm/d1"

/**
 * c.var.database に Drizzle のクライアントを設定する。
 * 本番は Cloudflare D1。テストはローカル D1 を使う。
 */
export const databaseMiddleware = factory.createMiddleware((c, next) => {
  c.set("database", drizzle(c.env.DB, { schema }))

  c.set("wallTime", () => Date.now())
  c.set("uuid", () => crypto.randomUUID())
  c.set("revisions", new RevisionStore(c.env.DB))
  return next()
})
