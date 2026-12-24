import type { Context } from "@open-base/core/lib/database/execution-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { PrepareChangeAudit } from "@open-base/core/system/audit/interface/operations/prepare-change-audit"

const actorAccountId = "0190005f-0000-7000-8000-000000000001"

type Options = Readonly<{
  /** 保存の先頭に並べる文。省くと、保存を断るものは無い。 */
  guards?: ReadonlyArray<D1PreparedStatement>
  audit?: Context["var"]["revisions"]["access"]["audit"]
}>

/** 会社へ書く主体を付けた実行環境。資格の確かめは入口の試験が持つので、ここでは確かめず、監査は実際に残す。 */
export function openCompanyAccess(c: Context, options: Options = {}): Context {
  const now = c.var.now()

  return withRevisionAccess(c, {
    accountId: actorAccountId,
    requestId: "company-test",
    now,
    guards: options.guards ?? [],
    disclose: async () => {},
    audit:
      options.audit ??
      ((change) =>
        new PrepareChangeAudit(c).execute({
          actorAccountId,
          authorization: { permission: "company:test" },
          change,
          request: { requestId: "company-test" },
          occurredAt: now,
        })),
  })
}
