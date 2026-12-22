import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { identitySubjectSchema } from "@open-base/core/system/identity/lib/authentication/identity-subject"

/** provider主体に対応するIdentityのメール受信可否を読む。profile不在時はnull。 */
export async function readSystemIdentityEmailEligibility(
  database: D1Database,
  input: Readonly<{ provider: string; subject: string }>,
): Promise<boolean | null | Error> {
  const subject = identitySubjectSchema.safeParse(input.subject)
  if (input.provider.length < 1 || input.provider.length > 100 || !subject.success) {
    return new Error("Invalid System Identity subject")
  }
  try {
    const row = await toD1Statement(
      database,
      sql`SELECT profile.can_receive_email
         FROM system_identity_bindings AS identity
         LEFT JOIN system_identity_profiles AS profile ON profile.identity_id = identity.id
         WHERE identity.provider = ${input.provider} AND identity.subject = ${subject.data} LIMIT 1`,
    ).first<{ can_receive_email: number | null }>()
    if (row === null || row.can_receive_email === null) {
      return null
    }
    if (row.can_receive_email !== 0 && row.can_receive_email !== 1) {
      return new Error("Invalid System Identity email eligibility")
    }
    return row.can_receive_email === 1
  } catch (cause) {
    return cause instanceof Error
      ? cause
      : new Error("System Identity email eligibility lookup failed")
  }
}
