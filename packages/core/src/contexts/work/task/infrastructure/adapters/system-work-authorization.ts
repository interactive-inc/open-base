import type { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import type { SystemWorkAuthenticationValue } from "@open-base/core/work/task/domain/values/system-work-authentication.value"

/**
 * 入口が確かめ終えた操作の資格。保存と開示の時にも有効かは、`c.var.revisions.access` の `guards` が確かめる。
 * `isReauthenticated` は、成果の確認、引き継ぎ、中止に求める直前の本人確認を済ませたか。求めない入口は常に true を渡す。
 */
export type SystemWorkAuthorization = Readonly<{
  actor: SystemWorkActorValue
  authentication: SystemWorkAuthenticationValue
  isAdmin: boolean
  isReauthenticated: boolean
  permission: string
}>
