import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

/** 同一provider・subjectのIdentityが既に存在するかを確認する。失効済みも重複として扱う。 */
export async function hasSystemIdentitySubject(
  database: D1Database,
  input: Readonly<{ provider: string; subject: string }>,
): Promise<boolean | Error> {
  if (
    input.provider.length < 1 ||
    input.provider.length > 100 ||
    input.subject.length < 1 ||
    input.subject.length > 320
  ) {
    return new Error("Invalid System Identity subject")
  }
  try {
    const row = await toD1Statement(
      database,
      sql`SELECT 1 AS found FROM system_identity_bindings
         WHERE provider = ${input.provider} AND subject = ${input.subject} LIMIT 1`,
    ).first<{ found: number }>()
    return row !== null
  } catch (cause) {
    return cause instanceof Error ? cause : new Error("System Identity lookup failed")
  }
}
