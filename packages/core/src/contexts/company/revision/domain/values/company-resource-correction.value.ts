import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

/** 変更に入れた版が、同じ資源のどの版を訂正するか。 */
export type CompanyResourceCorrection = Readonly<{
  type: ResourceRevisionValue["type"]
  id: string
  revision: number
  correctsRevision: number
}>
