import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { expect, test } from "vitest"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/preserved-record-disclosure-policy.repository"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { prepareDisclosurePolicyRows } from "@tests/system/prepare-disclosure-policy-rows.test-support"

async function fixture() {
  const db = await createLocalD1Database()
  await execSql(
    db,
    "CREATE TABLE test_authorization (allowed INTEGER NOT NULL); INSERT INTO test_authorization VALUES (1)",
  )
  const c = createContext(db)
  const repository = new PreservedRecordDisclosurePolicyRepository(c).withAuthorization({
    assertions: [
      db.prepare(
        "SELECT CASE WHEN (SELECT allowed FROM test_authorization) = 1 THEN 1 ELSE json_extract('', '$') END",
      ),
    ],
  })
  return { db, c, repository }
}

function publication(
  input: { id?: string; recordId?: string; revision?: number; status?: string } = {},
) {
  const entity = PreservedRecordDisclosurePolicyEntity.create({
    id: input.id ?? crypto.randomUUID(),
    revision: input.revision ?? 1,
    recordId: input.recordId ?? crypto.randomUUID(),
    status: input.status ?? "active",
    publishedAt: "2026-09-13T00:00:00Z",
    actorAccountId: "operator",
    reason: "Authorized disclosure",
    auditEventId: crypto.randomUUID(),
    grants: [
      {
        accountId: "eb2aaac2-352f-4196-8e01-adea61c54466",
        actions: ["read"],
        purposes: ["review"],
        validFrom: "2026-09-13T00:00:00.000Z",
        validUntil: "2026-09-13T01:00:00.000Z",
      },
    ],
  })
  if (entity instanceof Error) {
    throw entity
  }
  const audit = SystemAuditEventEntity.restore({
    eventId: entity.auditEventId,
    actorAccountId: entity.actorAccountId,
    action: "system.record.disclosure_policy.published",
    targetType: "system:record-disclosure-policy",
    targetId: entity.id,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: JSON.stringify(entity),
    metadataJson: null,
    occurredAtEpochMilliseconds: Date.parse(entity.publishedAt),
  })
  if (audit instanceof Error) {
    throw audit
  }
  return { entity, audit }
}

test("取り消した版を含む最新の開示設定を読む", async () => {
  const f = await fixture()
  const first = publication()
  expect(first.entity.publishedAt).toBe("2026-09-13T00:00:00.000Z")
  expect(await f.repository.findCurrent(first.entity.id)).toBeNull()
  await f.db.batch([...prepareDisclosurePolicyRows(f.c, first.entity, first.audit)])
  expect(await f.repository.findCurrent(first.entity.id)).toEqual(first.entity)
  const next = publication({
    id: first.entity.id,
    recordId: first.entity.recordId,
    revision: 2,
    status: "revoked",
  })
  await f.db.batch([...prepareDisclosurePolicyRows(f.c, next.entity, next.audit)])
  expect(await f.repository.findCurrent(first.entity.id)).toEqual(next.entity)
})

test("認可を失った後は開示設定を読ませない", async () => {
  const f = await fixture()
  const first = publication()
  await f.db.batch([...prepareDisclosurePolicyRows(f.c, first.entity, first.audit)])
  await execSql(f.db, "UPDATE test_authorization SET allowed = 0")
  expect(await f.repository.findCurrent(first.entity.id)).toBeInstanceOf(Error)
})

test("disclosure guard rejects changed policy and authorization before audited disclosure", async () => {
  const f = await fixture()
  const first = publication()
  await f.db.batch([...prepareDisclosurePolicyRows(f.c, first.entity, first.audit)])
  const request = {
    recordId: first.entity.recordId,
    accountId: "eb2aaac2-352f-4196-8e01-adea61c54466",
    action: "read",
    purpose: "review",
    at: new Date("2026-09-13T00:30:00Z"),
  }
  for (const denied of [
    { ...request, accountId: "operator" },
    { ...request, action: "export" },
    { ...request, purpose: "other" },
    { ...request, at: new Date("2026-09-13T01:00:00Z") },
  ]) {
    expect(f.repository.prepareDisclosureGuard(first.entity, denied)).toBeInstanceOf(Error)
  }
  const guard = f.repository.prepareDisclosureGuard(first.entity, request)
  if (guard instanceof Error) {
    throw guard
  }
  await f.db.batch([...guard])
  await execSql(f.db, "UPDATE test_authorization SET allowed = 0")
  expect(await f.db.batch([...guard]).catch((cause: unknown) => cause)).toBeInstanceOf(Error)
  await execSql(f.db, "UPDATE test_authorization SET allowed = 1")
  const revoked = publication({
    id: first.entity.id,
    recordId: first.entity.recordId,
    revision: 2,
    status: "revoked",
  })
  await f.db.batch([...prepareDisclosurePolicyRows(f.c, revoked.entity, revoked.audit)])
  await execSql(f.db, "CREATE TABLE test_disclosure_audit (id INTEGER)")
  expect(
    await f.db
      .batch([f.db.prepare("INSERT INTO test_disclosure_audit VALUES (1)"), ...guard])
      .catch((cause: unknown) => cause),
  ).toBeInstanceOf(Error)
  expect(
    await f.db
      .prepare("SELECT count(*) AS count FROM test_disclosure_audit")
      .first<Record<string, unknown>>(),
  ).toEqual({
    count: 0,
  })
  expect(f.repository.prepareDisclosureGuard(revoked.entity, request)).toBeInstanceOf(Error)
})
