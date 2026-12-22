/**
 * 取引先の主体にする社外の組織を、組織のAPIを通さずに記録する。取引先を作る試験で、主体の前提だけを用意する。
 * 組織の検査と版の規則は `src/routes/external.organizations.d1.test.ts` が確かめる。
 */
export async function recordExternalOrganization(
  db: D1Database,
  accountId: string,
  id: string = crypto.randomUUID(),
  name = "Example Organization",
) {
  await db
    .prepare(
      "INSERT INTO organization_revisions(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,1,?,?,?,?,?)",
    )
    .bind(
      id,
      accountId,
      crypto.randomUUID(),
      crypto.randomUUID(),
      new Date().toISOString(),
      JSON.stringify({
        id,
        expected_revision: 0,
        name,
        aliases: [],
        corporate_number: null,
        status: "active",
        reason: "Register",
      }),
    )
    .run()
  return { type: "organization" as const, id }
}

/**
 * 取引先の登録に、同じIDの社外の組織を主体として付ける。組織がまだ無ければ先に記録する。
 * 同じ取引先の版を足す試験でも、主体は最初の版と同じものになる。
 */
export async function withOrganizationSubject<T extends { id: string }>(
  db: D1Database,
  accountId: string,
  party: T,
) {
  const known = await db
    .prepare("SELECT 1 FROM organization_revisions WHERE record_id=? LIMIT 1")
    .bind(party.id)
    .first()
  if (known === null) {
    await recordExternalOrganization(db, accountId, party.id)
  }
  return { ...party, subject: { type: "organization" as const, id: party.id } }
}
