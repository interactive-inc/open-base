import { AgentHeartbeatPolicyValue } from "@open-base/core/access/identity/domain/values/agent-heartbeat-policy.value"
import { expect, test } from "vitest"

const settings = {
  scheduledGraceMs: 5000,
  minimumWindowMs: 20000,
  intervals: 3,
  heartbeatGraceMs: 1000,
}
const policy = new AgentHeartbeatPolicyValue(settings)
const start = "2026-01-01T00:00:00.000Z"
const heartbeat = { nextReportAt: null, lastHeartbeatAt: start, heartbeatIntervalSeconds: 10 }

test("次の報告予定を優先し、期限に達したときと停止後は応答なし", () => {
  const report = { ...heartbeat, nextReportAt: start }
  const before = new Date(Date.parse(start) + 4999)
  const deadline = new Date(Date.parse(start) + 5000)
  expect(policy.evaluate(report, before)).toEqual({ isAlive: true, aliveUntil: deadline })
  expect(policy.evaluate(report, deadline).isAlive).toBe(false)
  expect(policy.evaluate({ ...report, stoppedAt: start }, before).isAlive).toBe(false)
  expect(policy.evaluate({ nextReportAt: start }, before).isAlive).toBe(true)
  expect(policy.evaluate({ nextReportAt: "invalid" }, before).isAlive).toBe(false)
})

test("予定がなければ最後の報告から計算し、短い間隔や間隔の欠落に下限を使う", () => {
  expect(policy.deadline(heartbeat).getTime()).toBe(Date.parse(start) + 31000)
  for (const seconds of [1, null]) {
    expect(policy.deadline({ ...heartbeat, heartbeatIntervalSeconds: seconds }).getTime()).toBe(
      Date.parse(start) + 20000,
    )
  }
  expect(policy.evaluate({ ...heartbeat, stoppedAt: start }, new Date(start)).isAlive).toBe(false)
})

test("一覧のための読み取り期間は予定、間隔、下限のうち最も長いもの", () => {
  for (const delay of [0, 60000]) {
    for (const seconds of [1, 10, 60]) {
      const width = policy.maximumWindowMs({
        scheduledDelayMs: delay,
        heartbeatIntervalSeconds: seconds,
      })
      expect(width).toBe(Math.max(20000, delay + 5000, seconds * 3000 + 1000))
    }
  }
})

test("不正な設定や桁あふれで期限を延ばさない", () => {
  expect(() => new AgentHeartbeatPolicyValue({ ...settings, intervals: 0 })).toThrow(RangeError)
  expect(() => new AgentHeartbeatPolicyValue({ ...settings, scheduledGraceMs: -1 })).toThrow(
    RangeError,
  )
  expect(() =>
    policy.maximumWindowMs({ scheduledDelayMs: -1, heartbeatIntervalSeconds: 1 }),
  ).toThrow(RangeError)
  expect(() =>
    policy.deadline({ ...heartbeat, heartbeatIntervalSeconds: Number.MAX_SAFE_INTEGER }),
  ).toThrow(RangeError)
  expect(Object.isFrozen(policy)).toBe(true)
})

test("送信元の時計のずれを引き継がず、次の予定の上限と下限を守る", () => {
  const receivedAt = new Date("2026-03-01T00:00:00Z")
  const sentAt = new Date("2026-03-03T00:00:00Z")
  const schedule = (ms: number) =>
    policy
      .scheduledAt({
        sentAt,
        receivedAt,
        nextReportAt: new Date(sentAt.getTime() + ms),
        maximumDelayMs: 60000,
      })
      .getTime() - receivedAt.getTime()
  expect([schedule(-1), schedule(5000), schedule(90000), schedule(NaN)]).toEqual([
    0, 5000, 60000, 0,
  ])
})

test("停止した割当、古い端末、ほかの所有者の報告を採用しない", () => {
  const assignment = {
    ownerAccountId: "a",
    reporterAccountId: "a",
    assignedHostId: "h",
    hostId: "h",
    running: true,
  }
  expect(AgentHeartbeatPolicyValue.rejection(assignment)).toBeNull()
  expect(AgentHeartbeatPolicyValue.rejection({ ...assignment, reporterAccountId: "b" })).toBe(
    "forbidden",
  )
  expect(AgentHeartbeatPolicyValue.rejection({ ...assignment, running: false })).toBe("not_running")
  expect(AgentHeartbeatPolicyValue.rejection({ ...assignment, assignedHostId: null })).toBe(
    "host_mismatch",
  )
  const current = { hostId: "h", lastHeartbeatAt: "2027-01-01T00:00:02.000Z", isAlive: true }
  const instances = [
    { ...current, lastHeartbeatAt: "2027-01-01T00:00:01.000Z" },
    { ...current, lastHeartbeatAt: "2027-01-01T00:00:03.000Z", hostId: "previous" },
    current,
    { ...current, lastHeartbeatAt: "2027-01-01T00:00:04.000Z", isAlive: false },
  ]
  expect(AgentHeartbeatPolicyValue.active({ instances, hostId: "h", running: true })).toBe(current)
  expect(AgentHeartbeatPolicyValue.active({ instances, hostId: "h", running: false })).toBeNull()
  const latest = { hostId: "h", succeeded: true, revision: "r" }
  expect(AgentHeartbeatPolicyValue.isApplied({ hostId: "h", expectedRevision: "r", latest })).toBe(
    true,
  )
  expect(
    AgentHeartbeatPolicyValue.isApplied({ hostId: "new", expectedRevision: "r", latest }),
  ).toBe(false)
  expect(
    AgentHeartbeatPolicyValue.isApplied({
      hostId: "h",
      expectedRevision: "r",
      latest: { ...latest, succeeded: false },
    }),
  ).toBe(false)
})
