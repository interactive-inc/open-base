import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import type { ShareholderLinkPreparation } from "@open-base/core/governance/shareholder/application/save-shareholder-link"

export type ShareholderPermission =
  | "shareholder:read"
  | "shareholder:write"
  | "shareholder:link"
  | "shareholder:movement"
  | "shareholder:inspection"

/** 応答に載せる失敗の理由と状態。見つからない対象は404、人の判断の不足は403、それ以外は409。 */
export function shareholderFailure(result: string): never {
  const status = result.endsWith("_not_found")
    ? 404
    : result === "shareholder_human_decision_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}

/** 配備の設定から、株券発行会社かを読む。読めない値は設定の誤りとして止める。 */
export function parseShareholderCertificatesIssued(raw: string | undefined) {
  const value = raw?.trim() ?? ""
  if (value === "" || value === "false") return false
  if (value === "true") return true
  throw new HTTPException(503, { message: "shareholder_certificate_setting_invalid" })
}

/**
 * 株主名簿の主体。在籍と権限をSystemとCompanyで確かめ、すべての操作に `shareholder:read` を求める。個人の株主の氏名と
 * 住所は `shareholder:personal:read` を持つ人にだけ返す。結び付ける社外の人物と組織は各所有者の公開操作で読み、同じ
 * 条件の文を保存と同じバッチに並べる。相手の機能が無効か、その参照の権限が無ければ拒否する。異動、結び付け、請求を
 * 拒んだ記録は人の本人に限る。
 */
export async function prepareShareholderActor(
  c: Context<HonoEnv>,
  permission: ShareholderPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (!has("shareholder:read")) throw new HTTPException(403, { message: "permission_required" })
  const date = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (date instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const today = date
  const human = resolveOperationPrincipal(c) === "human"
  const personal = has("shareholder:personal:read")
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  /** 結び付ける相手の機能と参照の権限を確かめる。 */
  const reference = (feature: string) => {
    if (disabled.includes(feature) || !has(`${feature}:read`))
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
  }

  const link: ShareholderLinkPreparation = {
    decidedByHuman: human,
    checkSubject: async (subject) => {
      if (subject.type === "person") {
        reference("person")
        if (!(await isKnownPerson(actor, subject.person_id))) return "person_not_found"
        return [requireKnownPerson(actor.db, subject.person_id)]
      }
      reference("organization")
      if (!(await isKnownOrganization(actor, subject.organization_id)))
        return "organization_not_found"
      return [requireKnownOrganization(actor.db, subject.organization_id)]
    },
  }

  const certificatesIssued = () =>
    parseShareholderCertificatesIssued(c.env.SHAREHOLDER_CERTIFICATES_ISSUED)

  return { ...actor, today, human, personal, link, certificatesIssued }
}
