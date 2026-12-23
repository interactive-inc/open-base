import type { $brand } from "zod"

/** 組織の単位のID。部署コードは変わるので、参照にはこのIDを使う。 */
export type OrganizationUnitId = string & $brand<"WorkforceId:organization_unit">
