import { z } from "zod"

export type BudgetScope = z.infer<typeof schema>

const id = z.uuid().lowercase()

/**
 * 予算の組織の単位。会社全体か、Companyの組織の単位。登録した後は変えない。組織の単位は最初の版と確定の版で
 * Companyの公開操作で今日あることを確かめ、確定の版にその日の組織の単位の版を固定する。
 */
const schema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("company") }),
  z.strictObject({ kind: z.literal("organization"), organization_id: id }),
])
export const budgetScopeRules = Object.freeze({ schema })
