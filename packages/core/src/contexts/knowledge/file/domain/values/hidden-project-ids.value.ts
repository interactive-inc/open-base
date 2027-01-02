import type { SQL } from "drizzle-orm"

/**
 * 本人に見せられない案件の識別子を選ぶ問い合わせ。案件の決まりは案件の側が持つので、入口が案件の公開照会から渡す。
 * 本人の在籍か、案件を読む権限が分からなければ null を渡し、限定した案件を全て受け取る。
 */
export type HiddenProjectIds = (employeeId: string | null) => SQL
