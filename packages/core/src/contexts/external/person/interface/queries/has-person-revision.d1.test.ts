import { createContext } from "@open-base/core/lib/database/create-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { expect, test } from "vitest"
import { PersonEntity } from "@open-base/core/external/person/domain/entities/person.entity"
import { PersonChangeValue } from "@open-base/core/external/person/domain/values/person-change.value"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { HasPersonRevision } from "@open-base/core/external/person/interface/queries/has-person-revision"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"

test("人物の識別子と指定の版を両方照合する", async () => {
  const db = await createLocalD1Database()
  const accountId = crypto.randomUUID()

  await db
    .prepare(
      "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
    )
    .bind(accountId)
    .run()

  const context = withRevisionAccess(createContext(db), {
    guards: [],
    accountId,
    requestId: crypto.randomUUID(),
    now: new Date("2026-04-01T00:00:00.000Z"),
    disclose: async () => {},
    audit: () => [],
  })

  const id = crypto.randomUUID()
  const saved = await new PersonRepository(context).save(
    new PersonEntity({
      version: new PersonChangeValue({
        id,
        expected_revision: 0,
        name: "Alex Example",
        kana: null,
        status: "active",
      }),
    }),
    crypto.randomUUID(),
  )
  expect(saved).toEqual({ id, revision: 1 })

  const hasPersonRevision = new HasPersonRevision(context)
  expect(await hasPersonRevision.execute({ id, revision: 1 })).toBe(true)
  expect(await hasPersonRevision.execute({ id, revision: 2 })).toBe(false)
  expect(await hasPersonRevision.execute({ id: crypto.randomUUID(), revision: 1 })).toBe(false)
})
