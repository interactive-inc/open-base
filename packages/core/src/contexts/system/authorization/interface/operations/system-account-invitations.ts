import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  id: string
  token: string
  subject: string | null
  roleId: string
  resourceType: string | null
  resourceId: string | null
  relatedResourceId: string | null
  expiresAt: Date
  createdAt: Date
}>

/** 招待本体の保存境界。業務固有の付随情報は呼び出し側が同じ D1 batch に加える。 */
export class BuildSystemAccountInvitationInsert {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  execute(props: Props): D1PreparedStatement | Error {
    const database = this.c.env.DB

    const createdAt = props.createdAt.getTime()
    const expiresAt = props.expiresAt.getTime()

    if (
      props.id.length < 1 ||
      props.id.length > 255 ||
      !/^[a-f0-9]{64}$/.test(props.token) ||
      props.roleId.length < 1 ||
      props.roleId.length > 255 ||
      (props.subject !== null && props.subject.length > 320) ||
      (props.resourceType === null) !== (props.resourceId === null) ||
      (props.resourceType !== null &&
        (!/^[a-z][a-z0-9_]*(?::[a-z][a-z0-9_]*)+$/.test(props.resourceType) ||
          props.resourceType.length > 100 ||
          props.resourceId === null ||
          props.resourceId.length < 1 ||
          props.resourceId.length > 255)) ||
      (props.relatedResourceId !== null &&
        (props.resourceType === null ||
          props.relatedResourceId.length < 1 ||
          props.relatedResourceId.length > 255)) ||
      !Number.isSafeInteger(createdAt) ||
      !Number.isSafeInteger(expiresAt) ||
      expiresAt <= createdAt
    ) {
      return new Error("Invalid System account invitation")
    }

    return toD1Statement(
      database,
      sql`INSERT INTO system_account_invitations
        (id, token, subject, role_id, resource_type, resource_id, related_resource_id,
         accepted_by_account_id, expires_at, revoked_at, created_at, updated_at)
       VALUES (${props.id}, ${props.token}, ${props.subject}, ${props.roleId}, ${props.resourceType}, ${props.resourceId}, ${props.relatedResourceId}, NULL, ${expiresAt}, NULL, ${createdAt}, ${createdAt})`,
    )
  }
}
