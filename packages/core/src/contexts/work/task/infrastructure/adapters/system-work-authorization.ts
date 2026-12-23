import type { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import type { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import type { SystemWorkAuthenticationValue } from "@open-base/core/work/task/domain/values/system-work-authentication.value"

/** 確かめ終えた操作の資格。保存と開示の直前にも、同じ資格が今も有効かを assertions で確かめ直す。 */
export type SystemWorkAuthorization = Readonly<{
  actor: SystemWorkActorValue
  authentication: SystemWorkAuthenticationValue
  isAdmin: boolean
  permission: string
  assertions: () => ReadonlyArray<D1PreparedStatement> | SystemWorkItemError
}>
