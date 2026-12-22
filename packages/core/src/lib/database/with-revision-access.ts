import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"

/** 認可済みの操作だけに閲覧・保存の権限を渡す。元のリクエストや他の操作には共有しない。 */
export function withRevisionAccess<T extends RevisionAccess>(c: Context, access: T): Context {
  return { env: c.env, var: { ...c.var, revisions: c.var.revisions.forActor(access) } }
}
