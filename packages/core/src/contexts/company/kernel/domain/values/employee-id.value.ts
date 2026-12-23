import type { $brand } from "zod"

/** 従業員のID。確かめた文字列だけを受け取るため、ただの文字列と区別する。 */
export type EmployeeId = string & $brand<"WorkforceId:employee">
