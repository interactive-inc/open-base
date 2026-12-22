import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { requireActiveWhistleblowingEmployee } from "@/api/http/compliance/require-active-whistleblowing-employee"

type WhistleblowingPermission =
  | "whistleblowing:designation:read"
  | "whistleblowing:designation:write"
  | "whistleblowing:notice:write"

/**
 * 担当者の指定と周知の記録の主体。在籍と権限をSystemとCompanyで確かめ、指定の版と周知の記録の読み書きはSystemの
 * 監査に残す。指定の受諾は指定された本人が行い、権限を求めない（`acknowledge`）。指定と解除はSystemの申請で、
 * 案を書いた人とも代理とも異なる人の承認を確かめる。
 */
export async function requireWhistleblowingManager(
  c: Context<HonoEnv>,
  permission: WhistleblowingPermission | "acknowledge",
) {
  const actor =
    permission === "acknowledge"
      ? await requireActiveWhistleblowingEmployee(c)
      : await c.var.requireEmployedActor(permission)
  const today = c.var.businessDateOf(actor.now.toISOString())
  const human = c.var.resolveOperationPrincipal() === "human"

  const authorize = async (number: number, author: string, submittedAt: string) => {
    return c.var.verifyApproval({
      subject: "whistleblowing",
      procedure: c.env.WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: actor.accountId,
      at: actor.now,
    })
  }
  return { ...actor, today, human, authorize }
}
