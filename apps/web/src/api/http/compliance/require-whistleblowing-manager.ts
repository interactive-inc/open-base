import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { requireActiveEmployee } from "@/api/http/auth/require-active-employee"

type WhistleblowingPermission =
  | "whistleblowing:designation:read"
  | "whistleblowing:designation:write"
  | "whistleblowing:notice:write"

/**
 * 担当者の指定と周知の記録の主体。在籍と権限をSystemとCompanyで確かめ、指定の版と周知の記録の読み書きはSystemの
 * 監査に残す。指定の受諾と、自分の指定を読むことは指定された本人が行い、権限を求めない（`designee`）。
 */
export async function requireWhistleblowingManager(
  c: Context<HonoEnv>,
  permission: WhistleblowingPermission | "designee",
) {
  const actor =
    permission === "designee"
      ? await requireActiveEmployee(c, "designee_acknowledgment")
      : await c.var.requireEmployedActor(permission)
  const today = c.var.businessDateOf(actor.now.toISOString())
  const human = c.var.resolveOperationPrincipal() === "human"

  return { ...actor, today, human }
}
