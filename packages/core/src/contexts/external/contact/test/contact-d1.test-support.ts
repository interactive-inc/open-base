import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { ApplicationError } from "@open-base/core/lib/errors"
import { ContactEntity } from "@open-base/core/external/contact/domain/entities/contact.entity"
import { ContactChangeValue } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import { contactOf } from "@open-base/core/external/contact/test/contact.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

/**
 * 全migrationを適用したローカルD1に、記録する人のアカウントを一つ置く。`save` は渡した版を保存し、`issued` には文の本文が
 * 流した順に入る。
 */
export async function setupContacts() {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const issued: string[] = []
  const context = withRevisionAccess(
    createContext({
      prepare: (query) => {
        issued.push(query)
        return db.prepare(query)
      },
      batch: db.batch.bind(db),
    }),
    {
      guards: [],
      accountId,
      requestId: crypto.randomUUID(),
      now: new Date("2026-04-01T00:00:00.000Z"),
      disclose: async () => {},
      audit: () => [],
    },
  )

  const save = async (extra: Parameters<typeof contactOf>[0]) => {
    const command = new ContactChangeValue(contactOf(extra))
    const saved = await new ContactRepository(context).save(
      new ContactEntity({ version: command }),
      crypto.randomUUID(),
    )

    if (saved instanceof ApplicationError) {
      throw saved
    }

    return saved
  }

  return { db, issued, context, save }
}
