import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPasskeyEnrollmentAdapter } from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { SystemSecretValue } from "@open-base/core/system/identity/domain/values/system-secret.value"

type Props = Readonly<{ token: string; now: Date }>

/** 招待tokenが今使えるなら、その対象を返す。使えなければ null。 */
export class ReadPasskeyEnrollment {
  constructor(private readonly c: Context) {}

  async execute(props: Props) {
    const token = new SystemSecretValue({ value: props.token })

    if (!token.isWellFormed) {
      return null
    }

    const tokenHash = await token.hash()

    if (tokenHash instanceof Error) {
      return tokenHash
    }

    return await new SystemPasskeyEnrollmentAdapter(this.c).findUsable(tokenHash, props.now)
  }
}
