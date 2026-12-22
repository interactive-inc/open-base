import { EmployeeHoldsEmailSql } from "@open-base/core/company/workforce/interface/queries/employee-holds-email-sql"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { ExternalLink } from "@open-base/core/lib/validation/external-link.schema"
import { AccountHoldsEmailSql } from "@open-base/core/system/identity/interface/queries/account-holds-email-sql"
import { sql } from "drizzle-orm"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"

/**
 * 外部リンクのメールアドレスのうち、社内の人（在籍する従業員か閉じていないアカウント）が持つものを小文字で返す。
 * 確かめられなければ、社外の人として扱わずに 503 で断る。
 */
export async function readInternalEmails(
  c: Context<HonoEnv>,
  actor: EmployedActor,
  links: readonly ExternalLink[],
): Promise<string[]> {
  const emails = links
    .filter((link) => link.kind === "email")
    .map((link) => link.id.trim().toLowerCase())

  if (emails.length === 0) {
    return []
  }

  const businessDate = c.var.businessDateOf(actor.now.toISOString())

  const results = await c.env.DB.batch<{ internal: number }>([
    ...emails.map((email) => {
      const employee = new EmployeeHoldsEmailSql().execute({ businessDate, emails: [email] })
      const account = new AccountHoldsEmailSql().execute({ emails: [email] })

      return toD1Statement(c.env.DB, sql`SELECT (${employee} OR ${account}) AS internal`)
    }),
    ...actor.guards,
  ])

  return emails.filter((_, index) => {
    const internal = results[index]?.results[0]?.internal

    if (internal !== 0 && internal !== 1) {
      throw new HTTPException(503, { message: "person_email_check_unavailable" })
    }

    return internal === 1
  })
}
