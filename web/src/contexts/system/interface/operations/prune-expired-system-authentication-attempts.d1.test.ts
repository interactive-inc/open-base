import { expect, test } from "bun:test"
import { drizzle } from "drizzle-orm/d1"
import { pruneExpiredSystemAuthenticationAttempts } from "@system/interface/operations/prune-expired-system-authentication-attempts"
import { SystemSessionTestContext } from "@system/test/system-session-test-context.test-support"

/** 試行の記録を残す期間。最長の判定の窓 (1 時間) に 10 分の余裕を足した長さ。 */
const RETENTION = 70 * 60 * 1000

test("ローカルD1で期限境界と削除件数を確かめ、繰り返しても直近の試行を消さない", async () => {
  const fixture = await SystemSessionTestContext.create()
  const now = Date.parse("2026-11-18T15:00:00Z")
  for (const age of [RETENTION + 1, RETENTION, RETENTION - 1]) {
    await fixture.database
      .prepare(
        "INSERT INTO system_authentication_attempts (id, identifier, ip, attempted_at) VALUES (?, ?, ?, ?)",
      )
      .bind(crypto.randomUUID(), "legacy-attempt", "192.0.2.1", now - age)
      .run()
  }
  const context = { var: { database: drizzle(fixture.database), now: () => new Date(now) } }

  expect(await pruneExpiredSystemAuthenticationAttempts(context)).toBe(2)
  expect(
    await fixture.database
      .prepare(
        "SELECT COUNT(*) AS total, MIN(attempted_at) AS oldest FROM system_authentication_attempts",
      )
      .first<{ total: number; oldest: number }>(),
  ).toEqual({ total: 1, oldest: now - RETENTION + 1 })
  expect(await pruneExpiredSystemAuthenticationAttempts(context)).toBe(0)
}, 30000)
