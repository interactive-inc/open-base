import type { $brand } from "zod"

/** 有効期間を記録した操作のID。人事の発令と組織の変更の両方が使う。 */
export type PersonnelActionId = string & $brand<"WorkforceId:personnel_action">
