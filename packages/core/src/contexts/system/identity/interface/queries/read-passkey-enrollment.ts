import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  SystemPasskeyEnrollmentAdapter,
  type SystemPasskeyEnrollmentTarget,
} from "@open-base/core/system/identity/infrastructure/adapters/system-passkey-enrollment.adapter"
import { hashSystemPasskeyEnrollmentToken } from "@open-base/core/system/identity/lib/hash-system-passkey-enrollment-token"

type Props = Readonly<{ token: string; now: Date }>

/** 招待tokenが今使えるなら、その対象を返す。使えなければ null。 */
export class ReadPasskeyEnrollment {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<SystemPasskeyEnrollmentTarget | null | Error> {
    const tokenHash = await hashSystemPasskeyEnrollmentToken(props.token)

    if (tokenHash === null || tokenHash instanceof Error) {
      return tokenHash
    }

    return await new SystemPasskeyEnrollmentAdapter(this.c).findUsable(tokenHash, props.now)
  }
}
