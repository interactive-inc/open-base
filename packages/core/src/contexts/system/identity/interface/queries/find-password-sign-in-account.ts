import type { Context } from "@open-base/core/lib/database/execution-context"
import { EmailValue } from "@open-base/core/system/identity/domain/values/identity/email.value"
import { identitySubjectSchema } from "@open-base/core/system/identity/lib/authentication/identity-subject"
import type { SystemPasswordCredentialAdapter } from "@open-base/core/system/identity/infrastructure/adapters/auth/system-password-credential.adapter"

type Props = Readonly<{ email: string }>
/** 現時点で有効なサインイン資格だけを認証基盤へ渡す。 */
export class FindPasswordSignInAccount {
  constructor(
    private readonly c: Context,
    private readonly credentials: SystemPasswordCredentialAdapter,
  ) {
    Object.freeze(this)
  }
  async execute(props: Props) {
    const now = this.c.var.now()
    const email = EmailValue.create(props.email)

    if (email instanceof Error) {
      return null
    }

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("invalid authentication time")
    }

    const subject = identitySubjectSchema.safeParse(email.toString())

    if (!subject.success) {
      return null
    }

    const credential = await this.credentials.findBySubject(subject.data)

    if (credential instanceof Error || credential === null) {
      return credential
    }

    if (credential.account.status !== "active" || !credential.identity.wasActiveAt(now)) {
      return null
    }

    return Object.freeze({
      accountId: credential.account.id,
      email: email.toString(),
      passwordHash: credential.passwordHash,
    })
  }
}
