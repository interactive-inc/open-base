import type { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"
import { auditUnavailable } from "@/api/http/audit/audit-unavailable"
import { toPublicAuditSummary } from "@/api/http/audit/to-public-audit-summary"
import { z } from "zod"

/** 一覧の投影に足す詳細の項目。保存した文字列をそのまま返す。 */
const detailSchema = z.strictObject({
  authorization_json: z.string().nullable(),
  before_json: z.string().nullable(),
  after_json: z.string().nullable(),
  metadata_json: z.string().nullable(),
  client_ip: z.string().nullable(),
})

/** Projects a repository detail into the public contract, failing closed on any drift. */
export function toPublicAuditDetail(item: AuditEventDetailValue) {
  try {
    return {
      ...toPublicAuditSummary(item),
      ...detailSchema.parse({
        authorization_json: item.authorizationJson,
        before_json: item.beforeJson,
        after_json: item.afterJson,
        metadata_json: item.metadataJson,
        client_ip: item.clientIp,
      }),
    }
  } catch (error) {
    throw auditUnavailable(error)
  }
}
