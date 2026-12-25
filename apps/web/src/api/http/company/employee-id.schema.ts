import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { z } from "zod"

/** 要求と応答に書く従業員のID。 */
export const zEmployeeId = z
  .string()
  .regex(/^\S{1,128}$/)
  .transform((value) => WorkforceIdValue.restore("employee", value))
