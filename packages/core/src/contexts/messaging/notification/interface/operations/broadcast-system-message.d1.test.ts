import { expect, test } from "vitest"
import { BroadcastSystemMessage } from "@open-base/core/messaging/notification/interface/operations/broadcast-system-message"
import {
  first,
  notificationDatabase,
  second,
  senderContext,
  suspend,
  suspended,
} from "@open-base/core/messaging/notification/test/notification.test-support"

function fixture(db: Awaited<ReturnType<typeof notificationDatabase>>) {
  const directory = {
    guard: db.prepare("SELECT 1"),
    eligibleHumanIds: new Set([first, suspended]),
    activeAccounts: [
      { id: first, kind: "human", owner: null },
      { id: second, kind: "ai", owner: first },
      { id: second, kind: "ai", owner: first },
      { id: "outside", kind: "human", owner: null },
      { id: "wrong", kind: "ai", owner: "outside" },
      { id: "formerly", kind: "ai", owner: suspended },
      { id: "orphan", kind: "ai", owner: null },
      { id: "nested", kind: "ai", owner: second },
    ],
  }
  const input = {
    title: "連絡",
    body: "確認",
    idempotencyKey: crypto.randomUUID(),
    readDirectory: async () => directory,
    audience: "all" as const,
  }

  return {
    input,
    directory,
    stale: {
      ...directory,
      guard: db.prepare("SELECT json_extract('{}', 'broadcast_audience_changed')"),
    },
  }
}

test("名簿が保存直前に変われば、本文も宛先も保存せず同じ鍵でやり直せる", async () => {
  const db = await notificationDatabase()
  const send = new BroadcastSystemMessage(senderContext(db))
  const { input, stale } = fixture(db)
  expect(await send.execute({ ...input, readDirectory: async () => stale })).toMatchObject({
    code: "broadcast_audience_changed",
  })
  expect(await send.execute(input)).toMatchObject({ notify: [first, second] })
})

test("有効な対象者とそのAIだけに配信し、退職後の再送では名簿も新着も使わない", async () => {
  const db = await notificationDatabase()
  const { input } = fixture(db)
  const operation = new BroadcastSystemMessage(senderContext(db))
  const sent = await operation.execute(input)
  if (sent instanceof Error) {
    throw sent
  }
  expect(sent).toMatchObject({ count: 2, notify: [first, second] })
  await suspend(db, second)
  const replay = {
    ...input,
    readDirectory: async () => {
      throw new Error("unexpected_directory_read")
    },
  }
  expect(await operation.execute(replay)).toEqual({ id: sent.id, count: 2, notify: [] })
  for (const change of [
    { body: "changed" },
    { title: "changed" },
    { audience: "humans" as const },
  ]) {
    expect(await operation.execute({ ...replay, ...change })).toMatchObject({
      code: "idempotency_conflict",
    })
  }
  expect(await operation.execute({ ...input, idempotencyKey: crypto.randomUUID() })).toMatchObject({
    code: "recipient_not_found",
  })
})

test("同時に別の名簿で送っても先に保存した宛先だけに一度配信する", async () => {
  const db = await notificationDatabase()
  const send = new BroadcastSystemMessage(senderContext(db))
  const { input, directory, stale } = fixture(db)
  const inner = async () => {
    const sent = await send.execute({
      ...input,
      readDirectory: async () => ({
        ...directory,
        activeAccounts: directory.activeAccounts.slice(0, 1),
      }),
    })
    if (sent instanceof Error) {
      throw sent
    }
    expect(sent.notify).toEqual([first])
    return stale
  }
  expect(await send.execute({ ...input, readDirectory: inner })).toMatchObject({
    count: 1,
    notify: [],
  })
  const collision = { ...input, idempotencyKey: crypto.randomUUID() }
  const changed = await send.execute({
    ...collision,
    readDirectory: async () => {
      expect(await send.execute({ ...collision, body: "別の本文" })).toMatchObject({ count: 2 })
      return directory
    },
  })
  expect(changed).toMatchObject({ code: "idempotency_conflict" })
})

test("対象に有効な所有者がいないときはAIへの一斉送信を断る", async () => {
  const db = await notificationDatabase()
  const { input, directory } = fixture(db)
  const send = new BroadcastSystemMessage(senderContext(db))
  expect(
    await send.execute({
      ...input,
      audience: "agents",
      readDirectory: async () => ({ ...directory, eligibleHumanIds: new Set<string>() }),
    }),
  ).toMatchObject({ code: "empty_audience" })
})
