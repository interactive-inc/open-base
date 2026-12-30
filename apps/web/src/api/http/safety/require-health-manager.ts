import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { requireActiveEmployee } from "@/api/http/auth/require-active-employee"

/**
 * 健康の情報の担当者の指定を扱う主体。在籍と権限をSystemとCompanyで確かめ、指定の版の読み書きはSystemの監査に残す。
 * 指定の受諾と、自分の指定を読むことは指定された本人が行い、権限を求めない（`designee`）。健康の記録は読ませない。
 */
export async function requireHealthManager(
  c: Context<HonoEnv>,
  permission: "health:designation:read" | "health:designation:write" | "designee",
) {
  const actor =
    permission === "designee"
      ? await requireActiveEmployee(c, "designee_acknowledgment")
      : await c.var.requireEmployedActor(permission)
  const today = c.var.businessDateOf(actor.now.toISOString())
  const human = c.var.resolveOperationPrincipal() === "human"

  return { ...actor, today, human }
}
