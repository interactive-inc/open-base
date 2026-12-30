import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"

/** 台帳全体の権限に依らず、本人の指定や申請ごとの資格を別途確かめる操作のため、在籍と本人のセッションを確かめる。 */
export async function requireActiveEmployee(
  c: Context<HonoEnv>,
  basis: "designee_acknowledgment" | "submission_decider",
) {
  c.header("Cache-Control", "no-store")
  const employee = await c.var.findActiveEmployee(basis)
  if (employee instanceof ApplicationError) {
    throw toHttpException(employee)
  }
  return employee
}
