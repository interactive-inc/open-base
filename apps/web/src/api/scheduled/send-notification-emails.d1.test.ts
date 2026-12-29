import { expect, test, vi } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { sendNotificationEmails } from "@/api/scheduled/send-notification-emails"

test("新着のメールは受信可で確認済みの宛先だけに送り、同時起動と結果不明でも重ねて送らない", async () => {
  const { call, db, fixture } = await employedApiFixture("/", "all", ["notification:send"])
  const recipient = fixture.people[2]!
  const publish = async () => {
    const result = await call("system/notifications/messages", {
      recipient_account_id: recipient.accountId,
      title: "秘密の件名",
      body: "秘密の内容",
    })
    expect(result.status).toBe(201)
  }
  await publish()
  const now = new Date(
    (await db
      .prepare("SELECT max(delivered_at) AS at FROM system_notification_deliveries")
      .first<number>("at"))!,
  )
  const send = vi.fn(async (_mail: unknown) => ({ accepted: true }))
  const env = {
    DB: db,
    EMAIL: { send },
    NOTIFICATION_EMAIL_FROM: "notify@example.com",
    NOTIFICATION_EMAIL_SINCE: now.toISOString(),
  }
  const run = () => sendNotificationEmails(env, now)
  await sendNotificationEmails({ DB: db, EMAIL: { send } }, now)
  const profile = async (verified: number, allowed: number) => {
    await db
      .prepare(
        "UPDATE system_identity_profiles SET email_verified=?,can_receive_email=? WHERE identity_id IN (SELECT id FROM system_identity_bindings WHERE account_id=?)",
      )
      .bind(verified, allowed, recipient.accountId)
      .run()
  }
  await profile(0, 1)
  await run()
  await profile(1, 0)
  await run()
  expect(send).not.toHaveBeenCalled()
  await profile(1, 1)
  await Promise.all([run(), run()])
  expect(send).toHaveBeenCalledTimes(1)
  expect(send.mock.calls[0]?.[0]).toMatchObject({
    to: "member-2@example.com",
    from: { email: "notify@example.com" },
  })
  expect(JSON.stringify(send.mock.calls)).not.toContain("秘密")
  await publish()
  send.mockRejectedValueOnce(new Error("timeout"))
  await expect(run()).rejects.toThrow("notification_email_result_unknown")
  await run()
  expect(send).toHaveBeenCalledTimes(2)
})
