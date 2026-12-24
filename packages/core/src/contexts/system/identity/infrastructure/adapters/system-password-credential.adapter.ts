import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"
import { IdentityBindingEntity } from "@open-base/core/system/identity/domain/entities/identity-binding.entity"
import type { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import { PasswordHashValue } from "@open-base/core/system/identity/domain/values/password-hash.value"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import {
  systemIdentityBindings,
  systemPasswordCredentials,
} from "@open-base/core/database/schema/system/identity/system-core"
import { and, asc, desc, eq, gt, isNotNull, isNull, lte, or } from "drizzle-orm"

/**
 * 1つのAccountで照合するpassword credentialの上限。
 * passwordの照合は1件ごとに重いハッシュ計算を伴うため、1回の試行で照合する件数を数件に抑える。
 */
const MAX_ACCOUNT_PASSWORD_CANDIDATES = 5

type SystemPasswordCredential = Readonly<{
  account: AccountEntity
  identity: IdentityBindingEntity
  passwordHash: string
}>

type SystemPasswordAuthentication =
  | Readonly<{
      kind: "authenticated"
      accountId: AccountIdValue["value"]
      identityId: IdentityIdValue["value"]
      requiresPasswordRehash: boolean
      tokenVersion: number
    }>
  | Readonly<{ kind: "rejected"; reason: "invalid_credentials" }>

/** canonical Identity/password credential/AccountEntityを一つのDB snapshotとして復元する。 */
export class SystemPasswordCredentialAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async findBySubject(
    subject: IdentitySubjectValue,
  ): Promise<SystemPasswordCredential | null | Error> {
    try {
      const database = this.c.var.database

      const rows = await database
        .select({
          account: systemAccounts,
          identity: systemIdentityBindings,
          passwordHash: systemPasswordCredentials.passwordHash,
        })
        .from(systemIdentityBindings)
        .innerJoin(
          systemPasswordCredentials,
          eq(systemPasswordCredentials.identityId, systemIdentityBindings.id),
        )
        .innerJoin(systemAccounts, eq(systemAccounts.id, systemIdentityBindings.accountId))
        .where(
          and(
            eq(systemIdentityBindings.provider, "password"),
            eq(systemIdentityBindings.subject, subject.value),
          ),
        )
        .limit(1)

      const row = rows.at(0)

      if (row === undefined) {
        return null
      }

      const account = AccountEntity.create(row.account)

      if (account instanceof Error) {
        return account
      }

      const identity = IdentityBindingEntity.create(row.identity)

      if (identity instanceof Error) {
        return identity
      }

      return Object.freeze({ account, identity, passwordHash: row.passwordHash })
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to find System password credential")
    }
  }

  /**
   * Accountの有効なpassword credentialを、passwordを最近変えた順に上限件数まで読む。
   * pending・失効済みのIdentityは候補に含めない。
   */
  async findActiveByAccountId(
    accountId: AccountIdValue["value"],
    now: Date,
  ): Promise<ReadonlyArray<SystemPasswordCredential> | Error> {
    try {
      const database = this.c.var.database

      const rows = await database
        .select({
          account: systemAccounts,
          identity: systemIdentityBindings,
          passwordHash: systemPasswordCredentials.passwordHash,
        })
        .from(systemIdentityBindings)
        .innerJoin(
          systemPasswordCredentials,
          eq(systemPasswordCredentials.identityId, systemIdentityBindings.id),
        )
        .innerJoin(systemAccounts, eq(systemAccounts.id, systemIdentityBindings.accountId))
        .where(
          and(
            eq(systemIdentityBindings.accountId, accountId),
            eq(systemIdentityBindings.provider, "password"),
            isNotNull(systemIdentityBindings.activatedAt),
            lte(systemIdentityBindings.activatedAt, now),
            or(isNull(systemIdentityBindings.revokedAt), gt(systemIdentityBindings.revokedAt, now)),
          ),
        )
        .orderBy(
          desc(systemPasswordCredentials.changedAt),
          desc(systemIdentityBindings.createdAt),
          asc(systemIdentityBindings.id),
        )
        .limit(MAX_ACCOUNT_PASSWORD_CANDIDATES)

      const credentials: Array<SystemPasswordCredential> = []

      for (const row of rows) {
        const account = AccountEntity.create(row.account)

        if (account instanceof Error) {
          return account
        }

        const identity = IdentityBindingEntity.create(row.identity)

        if (identity instanceof Error) {
          return identity
        }

        credentials.push(Object.freeze({ account, identity, passwordHash: row.passwordHash }))
      }

      return Object.freeze(credentials)
    } catch (caught) {
      return caught instanceof Error
        ? caught
        : new Error("failed to find System password credential")
    }
  }

  /**
   * 認証済みAccountのpasswordを、そのAccountの有効なpassword credentialのどれかと照合する。
   * 一致したIdentityを返すので、呼び出し側はそのcredentialだけを更新できる。
   * 1回の試行で行うpassword照合の回数を抑えるため、照合するのはpasswordを最近変えた上限件数まで。
   */
  async authenticateAccount(
    command: Readonly<{
      accountId: AccountIdValue["value"]
      password: string
      pepper: string
      now: Date
    }>,
  ): Promise<SystemPasswordAuthentication | Error> {
    if (!Number.isSafeInteger(command.now.getTime())) {
      return new Error("System password authentication time is invalid")
    }

    const credentials = await this.findActiveByAccountId(command.accountId, command.now)

    if (credentials instanceof Error) {
      return credentials
    }

    const candidates = credentials.filter(
      (credential) =>
        credential.account.status === "active" && credential.identity.wasActiveAt(command.now),
    )

    const rejected = Object.freeze({
      kind: "rejected" as const,
      reason: "invalid_credentials" as const,
    })

    if (candidates.length === 0) {
      const verified = await this.verify(PasswordHashValue.decoy(), command)

      if (verified instanceof Error) {
        return verified
      }

      return rejected
    }

    for (const credential of candidates) {
      const passwordHash = new PasswordHashValue({ value: credential.passwordHash })
      const verified = await this.verify(passwordHash, command)

      if (verified instanceof Error) {
        return verified
      }

      if (!verified) {
        continue
      }

      return Object.freeze({
        kind: "authenticated" as const,
        accountId: credential.account.id,
        identityId: credential.identity.id,
        requiresPasswordRehash: passwordHash.needsRehash,
        tokenVersion: credential.account.tokenVersion,
      })
    }

    return rejected
  }

  /** Web Cryptoの失敗を、認証の拒否と区別できるErrorにする。 */
  private async verify(
    passwordHash: PasswordHashValue,
    command: Readonly<{ password: string; pepper: string }>,
  ): Promise<boolean | Error> {
    try {
      return await passwordHash.verify(command.password, command.pepper)
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to verify password")
    }
  }
}
