import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import type { CustomerPreparation } from "@open-base/core/external/counterparty/application/save-customer"
import type { CounterpartySubject } from "@open-base/core/external/counterparty/domain/customer-command"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"

/**
 * 取引先の主体。在籍と権限をSystemとCompanyで確かめる。取引先が指す組織か人物は各所有者の公開操作で読み、同じ条件の
 * 文を保存と同じバッチに並べる。指す種類の機能が無効か、その参照の権限が無ければ書き込ませない。
 */
export async function prepareCounterpartyActor(
  c: Context<HonoEnv>,
  permission: "counterparty:read" | "counterparty:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const allow = (subject: CounterpartySubject) => {
    if (disabled.includes(subject.type) || !actor.permissionKeys.has(`${subject.type}:read`))
      throw new HTTPException(403, { message: "counterparty_subject_forbidden" })
  }
  const subjects: CustomerPreparation = {
    isKnownSubject: async (subject) => {
      allow(subject)
      return subject.type === "organization"
        ? isKnownOrganization(actor, subject.id)
        : isKnownPerson(actor, subject.id)
    },
    requireKnownSubject: (subject) => {
      allow(subject)
      return subject.type === "organization"
        ? requireKnownOrganization(actor.db, subject.id)
        : requireKnownPerson(actor.db, subject.id)
    },
  }
  return { ...actor, subjects }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function counterpartyFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
