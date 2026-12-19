/** 同一バッチに組み込む文を準備する。実行と監査は呼び出し元がまとめる。 */
export const accountChanges = Object.freeze({
  prepareAttachIdentity(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?5, NULL
           WHERE EXISTS (SELECT 1 FROM system_accounts WHERE id = ?2)`)
  },

  prepareAttachIdentityProfile(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_identity_profiles
             (identity_id, email, email_verified, last_used_at, updated_at)
           VALUES (?1, ?2, 1, NULL, ?3)`)
  },

  prepareIncrementTokenVersion(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_accounts
           SET token_version = token_version + 1, updated_at = max(updated_at, ?2)
           WHERE id = ?1 AND token_version < 9007199254740991`)
  },

  prepareRegisterIdentity(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           SELECT ?1, ?2, ?3, ?4, ?5, ?6, NULL
           WHERE EXISTS (SELECT 1 FROM system_accounts WHERE id = ?2)
             AND (
               ?3 <> 'password'
               OR NOT EXISTS (
                 SELECT 1 FROM system_identity_bindings
                 WHERE account_id = ?2
                   AND provider = 'password'
                   AND revoked_at IS NULL
               )
             )`)
  },

  prepareRegisterIdentityProfile(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_identity_profiles
             (identity_id, email, email_verified, last_used_at, updated_at)
           VALUES (?1, ?2, ?3, NULL, ?4)`)
  },

  prepareStorePassword(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_password_credentials
                   (identity_id, password_hash, changed_at, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?3, ?3)`)
  },

  prepareRevokeIdentity(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_identity_bindings
           SET revoked_at = ?2
           WHERE id = ?1 AND revoked_at IS NULL`)
  },

  prepareDeletePassword(database: D1Database): D1PreparedStatement {
    return database.prepare("DELETE FROM system_password_credentials WHERE identity_id = ?1")
  },

  prepareInvalidateRoleSessions(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_accounts
           SET token_version = token_version + 1,
               updated_at = max(updated_at, ?2)
           WHERE id IN (
             SELECT account_id FROM system_role_bindings
             WHERE role_id = ?1 AND revoked_at IS NULL
           )
             AND token_version < 9007199254740991`)
  },

  prepareRegisterAccount(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
           VALUES (?1, 'active', 0, ?2, ?2)`)
  },

  prepareRegisterPrincipal(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_principals
             (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           VALUES (?1, ?2, 'human', ?2, NULL, 1, ?3, ?3)`)
  },

  prepareChangeAccountStatus(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_accounts
           SET status = ?2,
               token_version = ?3,
               updated_at = ?4
           WHERE id = ?1
             AND closed_at IS NULL
             AND status = ?5
             AND token_version = ?6
             AND updated_at = ?7`)
  },

  prepareProvisionHumanPrincipal(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_principals
             (id, account_id, kind, name, connector_id, revision, created_at, updated_at)
           VALUES (?1, ?2, 'human', ?3, NULL, 1, ?4, ?4)`)
  },

  prepareProvisionIdentity(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL)`)
  },

  prepareSuspendAccount(database: D1Database): D1PreparedStatement {
    return database.prepare(`UPDATE system_accounts
           SET status = 'suspended', token_version = token_version + 1,
               updated_at = max(updated_at, ?2)
           WHERE id = ?1 AND status <> 'suspended' AND token_version < 9007199254740991`)
  },

  prepareBootstrapAccount(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
           SELECT ?1, 'active', 0, ?2, ?2
           WHERE NOT EXISTS (
             SELECT 1 FROM system_accounts WHERE id <> 'system:migration'
           )
             AND NOT EXISTS (SELECT 1 FROM system_bootstrap_state WHERE singleton = 1)`)
  },

  prepareBootstrapIdentity(database: D1Database): D1PreparedStatement {
    return database.prepare(`INSERT INTO system_identity_bindings
             (id, account_id, provider, subject, created_at, activated_at, revoked_at)
           VALUES (?1, ?2, ?5, ?3, ?4, ?6, NULL)`)
  },
})
