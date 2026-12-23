import type { $brand } from "zod"

/** 雇用、状態、所属、責任、組織の単位の有効期間のID。訂正しても同じIDに版を足す。 */
export type WorkforcePeriodId = string & $brand<"WorkforceId:period">
