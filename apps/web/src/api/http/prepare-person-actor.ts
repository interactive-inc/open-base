import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import type { PersonDeletionPreparation } from "@open-base/core/external/person/application/delete-person"
import type { InternalEmailCheck } from "@open-base/core/external/person/domain/internal-email-check"
import { accountHoldsEmailSql } from "@open-base/core/system/identity/interface/queries/account-holds-email-sql"
import { employeeHoldsEmailSql } from "@open-base/core/company/workforce/interface/queries/employee-holds-email-sql"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { requirePartyUnreferenced as requireUnreferencedByAffiliations } from "@open-base/core/external/affiliation/interface/queries/require-party-unreferenced"
import { requireOwnerUnreferenced as requireUnreferencedByContacts } from "@open-base/core/external/contact/interface/queries/require-owner-unreferenced"
import { requireSubjectUnreferenced as requireUnreferencedByCounterparties } from "@open-base/core/external/counterparty/interface/queries/require-subject-unreferenced"
import { requireExternalUnreferenced as requireUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced"
import { requirePartyUnreferenced as requireUnreferencedByPrivacy } from "@open-base/core/compliance/privacy/interface/queries/require-party-unreferenced"
import { requirePartyUnreferenced as requireUnreferencedByShareholders } from "@open-base/core/governance/shareholder/interface/queries/require-party-unreferenced"

export type PersonPermission =
  | "person:read"
  | "person:write"
  | "person:note:read"
  | "person:note:write"

/**
 * 社外の人物の主体。在籍と権限をSystemとCompanyで確かめる。人物の参照の権限を、変更とメモの読み書きの前提にし、
 * 個人情報のメモの書き込みにはメモを読む権限も求める。人物を消すときは、所属、連絡先、取引先、問い合わせ、個人情報の
 * 請求、株主名簿の公開の文で、どの版もその人物を指していないことを削除と同じバッチで確かめる。社外の人物に持たせる
 * メールアドレスは、Companyの今日の在籍する従業員とSystemの閉じていないアカウントの本人確認の連絡先と比べ、社内の人の
 * ものでないことを保存と同じバッチでも確かめる。
 */
export async function preparePersonActor(c: Context<HonoEnv>, permission: PersonPermission) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (!has("person:read") || (permission === "person:note:write" && !has("person:note:read")))
    throw new HTTPException(403, { message: "permission_required" })
  const deletion: PersonDeletionPreparation = {
    unreferenced: (id) => {
      const person = { type: "person", id } as const
      return [
        requireUnreferencedByAffiliations(actor.db, person),
        requireUnreferencedByContacts(actor.db, person),
        requireUnreferencedByCounterparties(actor.db, person),
        requireUnreferencedByInquiries(actor.db, person),
        requireUnreferencedByPrivacy(actor.db, person),
        requireUnreferencedByShareholders(actor.db, person),
      ]
    },
  }
  /** 在籍は会社営業日で決めるので、メールアドレスを確かめるときだけ会社のタイムゾーンを求める。 */
  const internal = (emails: readonly string[]) => {
    const today = resolveCompanyBusinessDate({
      timeZone: c.env.COMPANY_TIME_ZONE,
      now: actor.now.toISOString(),
    })
    if (today instanceof Error)
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    return sql`(${employeeHoldsEmailSql(today, emails)} OR ${accountHoldsEmailSql(emails)})`
  }
  const staff: InternalEmailCheck = {
    includesAny: async (emails) => {
      const [result] = await actor.db.batch<{ internal: number }>([
        toD1Statement(actor.db, sql`SELECT ${internal(emails)} AS internal`),
        ...actor.guards,
      ])
      return result?.results[0]?.internal === 1
    },
    requireNone: (emails) => batchGuard(actor.db, sql`NOT ${internal(emails)}`),
  }
  return { ...actor, deletion, staff }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function personFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
