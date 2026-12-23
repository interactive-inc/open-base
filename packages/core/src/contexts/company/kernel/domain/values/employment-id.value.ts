import type { $brand } from "zod"

/** 雇用のID。同じ従業員でも、再び雇うと別のIDになる。 */
export type EmploymentId = string & $brand<"WorkforceId:employment">
