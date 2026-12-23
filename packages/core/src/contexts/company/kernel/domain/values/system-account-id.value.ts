import type { $brand } from "zod"

/** 従業員に対応するSystem AccountのID。Accountの正本はSystemが持つ。 */
export type SystemAccountId = string & $brand<"WorkforceId:system_account">
