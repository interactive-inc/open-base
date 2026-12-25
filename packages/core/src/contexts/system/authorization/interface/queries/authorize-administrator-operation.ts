import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  accountId: string
  tokenVersion: number
  sessionFamilyId: string | null
  now: Date
  stepUpToken: string | null
}>

/** 人の現在の `system:admin` と、渡されたときは再認証を確かめる。同じ確かめを、読み書きと同じバッチに並べる文で返す。 */
export class AuthorizeAdministratorOperation {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const proof = await new AuthorizeHumanOperation(this.c).execute({
      accountId: props.accountId,
      tokenVersion: props.tokenVersion,
      sessionFamilyId: props.sessionFamilyId,
      permissions: ["system:admin"],
      now: props.now,
    })

    if (proof instanceof Error || proof === "forbidden") {
      return proof
    }

    if (props.stepUpToken === null) {
      return proof.assertions
    }

    const hash = await new SystemSecretValue({ value: props.stepUpToken }).hash()

    if (hash instanceof Error) {
      return hash
    }

    return [
      ...proof.assertions,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
    SELECT 1 FROM system_step_up_grants WHERE account_id = ${props.accountId} AND token_hash = ${hash}
      AND issued_at <= ${props.now.getTime()} AND expires_at > ${props.now.getTime()} AND revoked_at IS NULL AND last_used_at <= ${props.now.getTime()}
    ) THEN 1 ELSE json_extract('{}', 'system_human_authorization_changed') END`,
      ),
    ]
  }
}
