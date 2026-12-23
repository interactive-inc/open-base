import { sql, type SQL } from "drizzle-orm"

type IdentityBinding = Readonly<{
  id: string
  accountId: string
  provider: string
  subject: string
  createdAt: number
  activatedAt: number | null
}>

/** 同一バッチに組み込む文を値ごと組み立てる。実行と監査は呼び出し元がまとめる。 */
export const accountChanges = Object.freeze({
  attachIdentity(
    input: Readonly<{
      id: string
      accountId: string
      provider: string
      subject: string
      at: number
    }>,
  ): SQL {
    return sql`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           SELECT ${input.id}, ${input.accountId}, ${input.provider}, ${input.subject}, ${input.at}, ${input.at}, NULL
           WHERE EXISTS (SELECT 1 FROM system_accounts WHERE id = ${input.accountId})`
  },

  attachIdentityProfile(
    input: Readonly<{ identityId: string; email: string; updatedAt: number }>,
  ): SQL {
    return sql`INSERT INTO system_identity_profiles
             (identity_id, email, email_verified, last_used_at, updated_at)
           VALUES (${input.identityId}, ${input.email}, 1, NULL, ${input.updatedAt})`
  },

  incrementTokenVersion(input: Readonly<{ accountId: string; at: number }>): SQL {
    return sql`UPDATE system_accounts
           SET token_version = token_version + 1, updated_at = max(updated_at, ${input.at})
           WHERE id = ${input.accountId} AND token_version < 9007199254740991`
  },

  registerIdentity(input: IdentityBinding): SQL {
    return sql`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           SELECT ${input.id}, ${input.accountId}, ${input.provider}, ${input.subject}, ${input.createdAt}, ${input.activatedAt}, NULL
           WHERE EXISTS (SELECT 1 FROM system_accounts WHERE id = ${input.accountId})
             AND (
               ${input.provider} <> 'password'
               OR NOT EXISTS (
                 SELECT 1 FROM system_identity_bindings
                 WHERE account_id = ${input.accountId}
                   AND provider = 'password'
                   AND revoked_at IS NULL
               )
             )`
  },

  registerIdentityProfile(
    input: Readonly<{
      identityId: string
      email: string | null
      emailVerified: number
      updatedAt: number
    }>,
  ): SQL {
    return sql`INSERT INTO system_identity_profiles
             (identity_id, email, email_verified, last_used_at, updated_at)
           VALUES (${input.identityId}, ${input.email}, ${input.emailVerified}, NULL, ${input.updatedAt})`
  },

  storePassword(input: Readonly<{ identityId: string; passwordHash: string; at: number }>): SQL {
    return sql`INSERT INTO system_password_credentials
                   (identity_id, password_hash, changed_at, created_at, updated_at)
                 VALUES (${input.identityId}, ${input.passwordHash}, ${input.at}, ${input.at}, ${input.at})`
  },

  revokeIdentity(input: Readonly<{ identityId: string; revokedAt: number }>): SQL {
    return sql`UPDATE system_identity_bindings
           SET revoked_at = ${input.revokedAt}
           WHERE id = ${input.identityId} AND revoked_at IS NULL`
  },

  deletePassword(input: Readonly<{ identityId: string }>): SQL {
    return sql`DELETE FROM system_password_credentials WHERE identity_id = ${input.identityId}`
  },

  invalidateRoleSessions(input: Readonly<{ roleId: string; at: number }>): SQL {
    return sql`UPDATE system_accounts
           SET token_version = token_version + 1,
               updated_at = max(updated_at, ${input.at})
           WHERE id IN (
             SELECT account_id FROM system_role_bindings
             WHERE role_id = ${input.roleId} AND revoked_at IS NULL
           )
             AND token_version < 9007199254740991`
  },

  registerAccount(input: Readonly<{ accountId: string; at: number }>): SQL {
    return sql`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
           VALUES (${input.accountId}, 'active', 0, ${input.at}, ${input.at})`
  },

  registerPrincipal(input: Readonly<{ principalId: string; accountId: string; at: number }>): SQL {
    return sql`INSERT INTO system_principals
             (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           VALUES (${input.principalId}, ${input.accountId}, 'human', ${input.accountId}, NULL, 1, ${input.at}, ${input.at})`
  },

  changeAccountStatus(
    input: Readonly<{
      accountId: string
      status: string
      tokenVersion: number
      updatedAt: number
      previous: Readonly<{ status: string; tokenVersion: number; updatedAt: number }>
    }>,
  ): SQL {
    return sql`UPDATE system_accounts
           SET status = ${input.status},
               token_version = ${input.tokenVersion},
               updated_at = ${input.updatedAt}
           WHERE id = ${input.accountId}
             AND closed_at IS NULL
             AND status = ${input.previous.status}
             AND token_version = ${input.previous.tokenVersion}
             AND updated_at = ${input.previous.updatedAt}`
  },

  provisionHumanPrincipal(
    input: Readonly<{ principalId: string; accountId: string; name: string; at: number }>,
  ): SQL {
    return sql`INSERT INTO system_principals
             (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           VALUES (${input.principalId}, ${input.accountId}, 'human', ${input.name}, NULL, 1, ${input.at}, ${input.at})`
  },

  provisionIdentity(input: IdentityBinding): SQL {
    return sql`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           VALUES (${input.id}, ${input.accountId}, ${input.provider}, ${input.subject}, ${input.createdAt}, ${input.activatedAt}, NULL)`
  },

  suspendAccount(input: Readonly<{ accountId: string; at: number }>): SQL {
    return sql`UPDATE system_accounts
           SET status = 'suspended', token_version = token_version + 1,
               updated_at = max(updated_at, ${input.at})
           WHERE id = ${input.accountId} AND status <> 'suspended' AND token_version < 9007199254740991`
  },

  bootstrapAccount(input: Readonly<{ accountId: string; at: number }>): SQL {
    return sql`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
           SELECT ${input.accountId}, 'active', 0, ${input.at}, ${input.at}
           WHERE NOT EXISTS (
             SELECT 1 FROM system_accounts WHERE id <> 'system:migration'
           )
             AND NOT EXISTS (SELECT 1 FROM system_bootstrap_state WHERE singleton = 1)`
  },
})
