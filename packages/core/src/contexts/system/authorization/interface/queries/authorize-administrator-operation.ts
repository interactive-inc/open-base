import { exists } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { abortUnless } from "@open-base/core/lib/database/abort-unless"
import { ReadUsedStepUpGrant } from "@open-base/core/system/identity/interface/queries/read-used-step-up-grant"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

type Props = Readonly<{
  /** HTTP は必ず渡す。本人確認を自分で行う従来の内部呼び出しは省略できる。 */
  authentication?: SystemReadAuthentication | undefined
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

    const assertions = [...proof.assertions]

    if ("authentication" in props) {
      if (
        !props.authentication ||
        props.authentication.accountId !== props.accountId ||
        props.authentication.tokenVersion !== props.tokenVersion ||
        props.authentication.sessionFamilyId !== props.sessionFamilyId
      ) {
        return "forbidden" as const
      }

      assertions.push(
        new AuthorizeSystemRead(this.c).prepareActive({
          authentication: props.authentication,
          at: props.now,
        }),
      )
    }

    if (props.stepUpToken === null) {
      return assertions
    }

    const hash = await new SystemSecretValue({ value: props.stepUpToken }).hash()

    if (hash instanceof Error) {
      return hash
    }

    assertions.push(
      toD1Statement(
        this.c.env.DB,
        abortUnless({
          database: this.c.var.database,
          condition: exists(
            new ReadUsedStepUpGrant(this.c).current({
              accountId: props.accountId,
              tokenHash: hash,
              at: props.now,
            }),
          ),
          reason: "system_human_authorization_changed",
        }),
      ),
    )

    return assertions
  }
}
