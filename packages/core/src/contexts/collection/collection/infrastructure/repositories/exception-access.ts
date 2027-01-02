import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"

/** 確かめ終えた履歴の例外の資格。閲覧と発行は、意図の記録を保管先が受け取るまで進めない。 */
export type ExceptionAccess = {
  actor: AppActor
  now: number
  guards: readonly D1PreparedStatement[]
  requireIntent: (metadata: Record<string, unknown>) => Promise<void>
  auditRead: (
    appId: string,
    action: string,
    metadata: Record<string, unknown>,
  ) => readonly D1PreparedStatement[]
}
