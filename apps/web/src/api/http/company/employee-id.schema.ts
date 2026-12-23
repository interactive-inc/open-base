import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { z } from "zod"

/** 要求と応答に書く従業員のID。 */
export const zEmployeeId = z
  .uuid()
  .lowercase()
  .transform((value) => WorkforceIdValue.restoreOpaque("employee", value))
