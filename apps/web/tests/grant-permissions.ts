/** 渡した権限だけを持つロールを作り、アカウントに付ける。 */
export async function grantPermissions(
  db: D1Database,
  accountId: string,
  permissions: readonly string[],
): Promise<void> {
  const role = crypto.randomUUID()
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?1,'custom:' || ?1,'custom','Example',0,0)",
      )
      .bind(role),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), accountId, role),
    ...permissions.map((key) =>
      db
        .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
        .bind(role, key),
    ),
  ])
}
