import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/definitions/system-read-authentication.definition"
import { PrepareSystemReadAuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/prepare-system-read-authorization.adapter"
import { SystemFeaturePermission } from "@open-base/core/system/authorization/domain/catalogs/iam/system-feature-permission.catalog"

/** 実行者の発行元と保全の操作権限を検査する。会社上の承認と移管元へのアクセス権は別途要求する。 */
export async function preparePreservedRecordWriteAuthorization(
  context: SystemD1Context,
  input: Readonly<{ authentication: SystemReadAuthentication; at: Date }>,
) {
  const proof = await new PrepareSystemReadAuthorizationAdapter(context).prepare(
    input.authentication,
    input.at,
  )
  if (proof instanceof Error || proof === null) return proof
  if (!proof.permissionKeys.has(SystemFeaturePermission.RECORD_PRESERVE.key)) return null
  return proof
}
