import type { AppChangeEntity } from "@open-base/core/collection/collection/domain/entities/app-change.entity"
import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"

/** 確かめ終えたアプリの書き込みの資格。確かめ直す文と監査の文を、変更と同じバッチで実行する。 */
export type AppWriteAccess = Readonly<{
  actor: AppActor
  guards: readonly D1PreparedStatement[]
  canReferenceEmployees: (ids: readonly string[]) => Promise<boolean>
  auditRead: (
    targetId: string,
    view: string,
    metadata: Record<string, unknown>,
  ) => readonly D1PreparedStatement[]
  audit: (change: AppChangeEntity) => readonly D1PreparedStatement[]
}>
