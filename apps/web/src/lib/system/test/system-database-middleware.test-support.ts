import { createContext } from "@open-base/core/lib/database/execution-context"
import { systemFactory } from "@/lib/system/request-environment/system-factory"

/** System ルートを単独で検証するときにも、本番と同じ D1 接続から要求ごとの保存先を作る。 */
export const systemDatabaseMiddleware = systemFactory.createMiddleware((context, next) => {
  const c = createContext(context)
  context.set("database", c.var.database)
  context.set("wallTime", c.var.wallTime)
  context.set("uuid", c.var.uuid)
  context.set("revisions", c.var.revisions)
  return next()
})
