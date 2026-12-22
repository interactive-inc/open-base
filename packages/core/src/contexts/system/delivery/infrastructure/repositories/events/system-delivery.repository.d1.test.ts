import { SystemInboxRepository } from "@open-base/core/system/delivery/infrastructure/repositories/events/system-inbox.repository"
import { createContext } from "@open-base/core/lib/database/create-context"
import { readSchemaSql } from "@open-base/core/lib/database/schema.test-support"
import { execSql } from "@system/test/local-d1/exec-sql.test-support"
import { SystemDeliveryEntity } from "@open-base/core/system/delivery/domain/entities/system-delivery.entity"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/events/system-delivery.repository"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { describe, expect, test } from "vitest"

const coreSql = readSchemaSql("system-core.sql")
const deliverySql = readSchemaSql("system-delivery.sql")
const now = new Date("2026-01-01T00:00:00.000Z")
const accountId = zAccountId.parse("c0975461-26d2-43a1-86d2-124bd000d9c9")

describe("SystemDeliveryRepository", () => {
  test("jobを冪等登録し、lease失敗をdead letterと同じtransactionで確定する", async () => {
    const fixture = await createFixture()
    const repository = new SystemDeliveryRepository(createContext(fixture.database))
    const queued = createDelivery("a".repeat(64))
    expect(await repository.create(queued, accountId, null, [])).toMatchObject({
      status: "created",
    })
    expect(await repository.create(queued, accountId, null, [])).toMatchObject({
      status: "replayed",
    })
    expect(await repository.create(createDelivery("b".repeat(64)), accountId, null, [])).toBe(
      "conflict",
    )

    const leased = queued.claim(accountId, "c".repeat(64), now, 10_000)
    expect(leased).toBeInstanceOf(SystemDeliveryEntity)
    if (!(leased instanceof SystemDeliveryEntity)) {
      return
    }
    expect(await repository.update(queued, leased, [])).toBe("updated")
    const failed = leased.fail(
      accountId,
      "c".repeat(64),
      "remote.failed",
      new Date(now.getTime() + 1_000),
      new Date(now.getTime() + 2_000),
    )
    expect(failed).toBeInstanceOf(SystemDeliveryEntity)
    if (!(failed instanceof SystemDeliveryEntity)) {
      return
    }
    expect(await repository.update(leased, failed, [])).toBe("updated")
    const deadLetters = await repository.findDeadLetters()
    expect(deadLetters).toMatchObject([
      {
        sourceType: "job",
        sourceId: "01900054-0000-7000-8000-000000000001",
        reasonCode: "remote.failed",
        attempt: 1,
      },
    ])
    if (deadLetters instanceof Error || deadLetters[0] === undefined) {
      return
    }
    const requeued = createRequeuedDelivery(deadLetters[0].id, deadLetters[0].payloadDigest)
    expect(await repository.requeueDeadLetter(deadLetters[0].id, requeued, accountId, [])).toEqual({
      status: "created",
      jobId: requeued.id,
    })
    expect(await repository.requeueDeadLetter(deadLetters[0].id, requeued, accountId, [])).toEqual({
      status: "replayed",
      jobId: requeued.id,
    })
  })

  test("inboxの同一外部messageをdigestで再生判定し、拒否をdead letterへ残す", async () => {
    const fixture = await createFixture()
    const context = createContext(fixture.database)
    const repository = new SystemDeliveryRepository(context)
    const inbox = new SystemInboxRepository(context)
    const input = {
      id: "inbox:1",
      sourceKey: "source:1",
      externalMessageId: "external:1",
      payloadDigest: "d".repeat(64),
      receivedAt: now,
    }
    expect(await inbox.acceptInbox(input, [])).toMatchObject({
      status: "accepted",
      message: { id: input.id },
    })
    expect(await inbox.acceptInbox({ ...input, id: "inbox:2" }, [])).toMatchObject({
      status: "replayed",
      message: { id: input.id },
    })
    expect(
      await inbox.acceptInbox({ ...input, id: "inbox:3", payloadDigest: "e".repeat(64) }, []),
    ).toBe("conflict")
    expect(
      await inbox.completeInbox(
        input.id,
        "rejected",
        "signature.invalid",
        new Date(now.getTime() + 1_000),
        [],
      ),
    ).toBe("updated")
    expect(await repository.findDeadLetters()).toMatchObject([
      { sourceType: "inbox", sourceId: "inbox:1", reasonCode: "signature.invalid" },
    ])
  })
  test("jobの別ID再送は進行済み実体を返しhandler相違は競合する", async () => {
    const fixture = await createFixture()
    const repository = new SystemDeliveryRepository(createContext(fixture.database))
    const queued = createDelivery("a".repeat(64))
    expect(await repository.create(queued, accountId, null, [])).toMatchObject({
      status: "created",
    })
    const leased = queued.claim(accountId, "c".repeat(64), now, 10_000)
    if (leased instanceof Error) {
      throw leased
    }
    expect(await repository.update(queued, leased, [])).toBe("updated")
    const replay = await repository.replay({
      kind: "job",
      operationKey: queued.operationKey,
      idempotencyKey: queued.idempotencyKey,
      payloadDigest: queued.payloadDigest,
      handlerKey: null,
    })
    expect(replay).toMatchObject({
      status: "replayed",
      delivery: { id: queued.id, status: "leased", attempt: 1 },
    })
    expect(
      await repository.replay({
        kind: "job",
        operationKey: queued.operationKey,
        idempotencyKey: queued.idempotencyKey,
        payloadDigest: queued.payloadDigest,
        handlerKey: "record.handler",
      }),
    ).toBe("conflict")
    const resend = SystemDeliveryEntity.create({
      id: crypto.randomUUID(),
      kind: "job",
      operationKey: queued.operationKey,
      payloadDigest: queued.payloadDigest,
      idempotencyKey: queued.idempotencyKey,
      status: "queued",
      attempt: 0,
      maxAttempts: 1,
      availableAt: now,
      leaseAccountId: null,
      leaseTokenHash: null,
      leaseExpiresAt: null,
      lastErrorCode: null,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    })
    if (resend instanceof Error) {
      throw resend
    }
    expect(await repository.create(resend, accountId, null, [])).toMatchObject({
      status: "replayed",
      delivery: { id: queued.id, status: "leased", attempt: 1 },
    })
  })

  test("inboxの監査batch失敗は受信を部分保存しない", async () => {
    const fixture = await createFixture()
    const repository = new SystemInboxRepository(createContext(fixture.database))
    const result = await repository.acceptInbox(
      {
        id: "inbox:rollback",
        sourceKey: "source:rollback",
        externalMessageId: "external:rollback",
        payloadDigest: "a".repeat(64),
        receivedAt: now,
      },
      [fixture.database.prepare("INSERT INTO missing_audit_table (id) VALUES ('failed')")],
    )
    expect(result).toBeInstanceOf(Error)
    expect(
      await fixture.database
        .prepare("SELECT count(*) AS total FROM system_inbox_messages")
        .first<Record<string, unknown>>(),
    ).toEqual({ total: 0 })
  })
})

async function createFixture(): Promise<Readonly<{ database: D1Database }>> {
  const database = await createLocalD1Database({ schema: "" })
  await execSql(database, coreSql)
  await execSql(database, deliverySql)
  await execSql(
    database,
    `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
     VALUES ('c0975461-26d2-43a1-86d2-124bd000d9c9', 'active', 0, 1, 1);`,
  )
  return { database }
}

function createDelivery(payloadDigest: string): SystemDeliveryEntity {
  const delivery = SystemDeliveryEntity.create({
    id: "01900054-0000-7000-8000-000000000001",
    kind: "job",
    operationKey: "record.process",
    payloadDigest,
    idempotencyKey: "command:1",
    status: "queued",
    attempt: 0,
    maxAttempts: 1,
    availableAt: now,
    leaseAccountId: null,
    leaseTokenHash: null,
    leaseExpiresAt: null,
    lastErrorCode: null,
    createdAt: now,
    updatedAt: now,
    completedAt: null,
  })
  if (delivery instanceof Error) {
    throw delivery
  }
  return delivery
}

function createRequeuedDelivery(deadLetterId: string, payloadDigest: string): SystemDeliveryEntity {
  const delivery = SystemDeliveryEntity.create({
    id: "01900054-0000-7000-8000-000000000004",
    kind: "job",
    operationKey: "system.dead_letter.reprocess.job",
    payloadDigest,
    idempotencyKey: `dead-letter:${deadLetterId}`,
    status: "queued",
    attempt: 0,
    maxAttempts: 3,
    availableAt: new Date(now.getTime() + 2_000),
    leaseAccountId: null,
    leaseTokenHash: null,
    leaseExpiresAt: null,
    lastErrorCode: null,
    createdAt: new Date(now.getTime() + 2_000),
    updatedAt: new Date(now.getTime() + 2_000),
    completedAt: null,
  })
  if (delivery instanceof Error) {
    throw delivery
  }
  return delivery
}
