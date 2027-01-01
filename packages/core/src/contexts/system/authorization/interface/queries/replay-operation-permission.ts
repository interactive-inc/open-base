import { z } from "zod"
import { EvaluateSystemAccessService } from "@open-base/core/system/authorization/domain/services/evaluate-system-access.service"
import { RoleBindingResourceValue } from "@open-base/core/system/authorization/domain/values/role-binding-resource.value"

const snapshot = z.strictObject({
  version: z.literal(1),
  permissions: z.array(z.string()),
  scoped: z.array(z.tuple([z.string(), z.array(z.string())])),
  delegation: z
    .strictObject({
      expiresAt: z.iso.datetime({ offset: true }),
      grantFingerprint: z.string().regex(/^[0-9a-f]{64}$/u),
    })
    .nullable(),
})

type Props = Readonly<{
  authorityJson: string | null
  permission: string
  resource: { type: string; id: string } | null
}>

/** 当時の認証で確認した技術権限だけを再判定する。業務の承認や人の判断を代替しない。 */
export class ReplayOperationPermission {
  execute(props: Props) {
    if (props.authorityJson === null) {
      return null
    }

    const parsed = snapshot.safeParse(JSON.parse(props.authorityJson))

    if (!parsed.success) {
      return new Error("authority_evidence_unavailable")
    }

    const resource = props.resource ? RoleBindingResourceValue.scopeKeyFor(props.resource) : null

    const result = new EvaluateSystemAccessService().permissionDecision({
      permissionKeys: new Set(parsed.data.permissions),
      scopedPermissionKeys: new Map(parsed.data.scoped.map((pair) => [pair[0], new Set(pair[1])])),
      resourceScope: resource,
      requiredPermission: props.permission,
    })

    return { result, delegation: parsed.data.delegation }
  }
}
