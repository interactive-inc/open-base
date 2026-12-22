import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { requireActiveWhistleblowingEmployee } from "@/api/http/compliance/require-active-whistleblowing-employee"

/**
 * 在籍している従業員なら誰でも読める窓口の案内（担当者の一覧と周知の記録）の主体。権限を求めず、在籍と人の本人の
 * セッションだけを確かめる。通報の中身には触れず、書き込みには使わない。
 */
export async function requireWhistleblowingEmployee(c: Context<HonoEnv>) {
  const actor = await requireActiveWhistleblowingEmployee(c)
  return {
    ...actor,
    today: c.var.businessDateOf(actor.now.toISOString()),
    audit: (): never => {
      throw new HTTPException(403, { message: "permission_required" })
    },
  }
}
