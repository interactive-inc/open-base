import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SessionFamilyId } from "@open-base/core/system/identity/lib/authentication/session-family-id"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type SystemReadAuthentication,
  authenticationOrigin,
} from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { systemLoginCodeHash } from "@open-base/core/system/identity/lib/auth/system-login-code-hash"

type Origin = Readonly<{
  accountId: AccountId
  tokenVersion: number
  sessionFamilyId: SessionFamilyId | null
  machineCredentialId: string | null
  identityBindingId: string | null
}>

type SystemBrowserLoginCodeCreation = "created" | "rejected"

type Deps = Readonly<{
  loginCodes: Readonly<{
    createSystemBrowserLoginCode: (
      input: Readonly<{
        codeHash: string
        origin: Origin
        createdAt: Date
        expiresAt: Date
      }>,
    ) => Promise<SystemBrowserLoginCodeCreation | Error>
  }>
}>

type Props = Readonly<{
  /** 発行を求めた認証。codeはこの認証のtoken versionへ束縛し、交換時に現在値と一致しなければ拒否する。 */
  authentication: SystemReadAuthentication
  /** 発行を求めたaccess tokenのSession family。交換時に失効していれば拒否する。 */
  sessionFamilyId: unknown
}>

type SystemBrowserLoginCode = Readonly<{
  code: string
  expiresInSeconds: number
}>

/**
 * 認証済みSystem Accountへ短命なbrowser login codeを発行する。
 * 入口で受け付けた認証の世代と発行元が保存の時点で失効していれば、コードを保存せず null を返す。
 * codeは発行元credentialのtoken versionとSession familyへ束縛し、password resetやlogoutの後に
 * 失効前のcredentialから得たcodeで新しいSessionを作れないようにする。
 * machine credentialで認証した要求には発行しない。機械の主体がbrowserでloginする理由は無く、
 * 交換で作るbrowser Sessionは元のcredentialの失効に連動しないためである。
 */
export class CreateSystemBrowserLoginCode {
  private readonly codeTtlMilliseconds = 60_000

  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemBrowserLoginCode | null | Error> {
    const now = this.c.var.now()

    if (!Number.isSafeInteger(now.getTime())) {
      return new Error("browser login code is unavailable")
    }

    const origin = authenticationOrigin(props.authentication, props.sessionFamilyId)

    if (origin === null || origin instanceof Error) {
      return origin
    }

    const rawCode = this.c.var.uuid()
    const codeHash = await systemLoginCodeHash(rawCode)

    if (codeHash instanceof Error) {
      return codeHash
    }

    const creation = await this.deps.loginCodes.createSystemBrowserLoginCode({
      codeHash,
      origin,
      createdAt: now,
      expiresAt: new Date(now.getTime() + this.codeTtlMilliseconds),
    })

    if (creation instanceof Error) {
      return creation
    }

    if (creation === "rejected") {
      return null
    }

    return {
      code: rawCode,
      expiresInSeconds: this.codeTtlMilliseconds / 1_000,
    }
  }
}
