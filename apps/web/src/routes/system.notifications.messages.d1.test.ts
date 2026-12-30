import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"

const path = "system/notifications/messages"

test("会話の両者だけが読んで返信でき、再送で二重に届かない", async () => {
  const { call, db, fixture, person } = await employedApiFixture("/", "all", ["notification:send"])
  const other = fixture.people[2]!
  const outsider = fixture.people[3]!
  const input = {
    recipient_account_id: other.accountId,
    title: "確認",
    body: "状況を教えてください",
  }
  const key = crypto.randomUUID()
  const send = () => call(path, input, key)
  const [first, concurrent] = await Promise.all([send(), send()])
  expect(first.status).toBe(201)
  const result = (await first.json()) as { thread_id: string }
  expect(await concurrent.json()).toEqual(result)
  expect(await (await send()).json()).toEqual(result)
  expect((await call(path, { ...input, body: "変更" }, key)).status).toBe(409)
  const read = async (as: typeof person, query: string) =>
    (await call(path + query, undefined, undefined, undefined, undefined, as)).json()
  expect(await read(other, "?unread=true")).toMatchObject({
    messages: [{ sender_account_id: person.accountId, body: input.body }],
  })
  const thread = "?thread_id=" + result.thread_id
  const reply = (as: typeof person) =>
    call(
      path,
      { thread_id: result.thread_id, body: "確認済み" },
      undefined,
      undefined,
      undefined,
      as,
    )
  expect((await reply(other)).status).toBe(403)
  await grantPermissions(db, outsider.accountId, ["notification:send"])
  expect((await reply(outsider)).status).toBe(404)
  expect(await read(outsider, thread)).toMatchObject({ messages: [] })
  await grantPermissions(db, other.accountId, ["notification:send"])
  expect((await reply(other)).status).toBe(201)
  expect(await read(person, thread)).toMatchObject({
    messages: [
      { body: "確認済み", recipient_account_id: person.accountId },
      { body: input.body, delivery_id: null },
    ],
  })
  const inbox = (await read(person, "?unread=true")) as { messages: { delivery_id: string }[] }
  const delivery = inbox.messages[0]!.delivery_id
  const mark = await call(
    "system/notifications/" + delivery,
    { read: true },
    undefined,
    undefined,
    undefined,
    person,
    undefined,
    {},
    "PATCH",
  )
  expect(mark.status).toBe(200)
  expect(await read(person, "?unread=true")).toMatchObject({ messages: [] })
  expect(await read(other, thread)).toMatchObject({
    messages: [{ read_at: null, delivery_id: null }, { body: input.body }],
  })
})

test("ページがちょうど埋まった最終ページに続きはなく、自分宛ての非表示も会話に残らない", async () => {
  const { call, person } = await employedApiFixture("/", "all", ["notification:send"])
  const sent = await call(path, {
    recipient_account_id: person.accountId,
    title: "確認",
    body: "最初",
  })
  const { thread_id } = (await sent.json()) as { thread_id: string }
  expect((await call(path, { thread_id, body: "次" })).status).toBe(201)
  const list = async (offset: number) =>
    (await call(path + "?thread_id=" + thread_id + "&limit=1&offset=" + offset)).json()
  expect(await list(0)).toMatchObject({ messages: [{ body: "次" }], next_offset: 1 })
  const last = (await list(1)) as { messages: { delivery_id: string }[] }
  expect(last).toMatchObject({ messages: [{ body: "最初" }], next_offset: null })
  const dismissed = await call(
    "system/notifications/" + last.messages[0]!.delivery_id,
    undefined,
    undefined,
    undefined,
    undefined,
    person,
    undefined,
    {},
    "DELETE",
  )
  expect(dismissed.status).toBe(204)
  expect(await list(0)).toMatchObject({ messages: [{ body: "次" }], next_offset: null })
  expect(await list(1)).toMatchObject({ messages: [], next_offset: null })
})

test("通知の題名と本文の上限で絵文字を一文字と数える", async () => {
  const { call, person } = await employedApiFixture("/", "all", ["notification:send"])
  const title = "📩".repeat(200)
  const message = { recipient_account_id: person.accountId, title, body: "📩".repeat(10_000) }
  expect((await call(path, message)).status).toBe(201)
  expect((await call(path, { ...message, title: title + "a" })).status).toBe(400)
  expect((await call(path, { ...message, body: message.body + "a" })).status).toBe(400)
  const notice = {
    recipient_account_ids: [person.accountId],
    kind: "example:notice",
    title,
    body: "📩".repeat(20_000),
  }
  expect((await call("system/notifications", notice)).status).toBe(201)
  expect((await call("system/notifications", { ...notice, body: notice.body + "a" })).status).toBe(
    400,
  )
})
