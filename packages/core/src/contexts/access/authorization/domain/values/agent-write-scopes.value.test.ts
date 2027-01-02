import { test, expect } from "vitest"
import { AgentWriteScopesValue } from "@open-base/core/access/authorization/domain/values/agent-write-scopes.value"

const rule = {
  credential_id: "machine",
  operation: "PATCH /records/:group",
  params: { group: "g" },
  body_id: "record",
  expires_at: "2027-01-01T00:00:00Z",
}
const request = {
  credentialId: "machine",
  operation: rule.operation,
  params: rule.params,
  body: { id: "record" },
  now: new Date("2026-12-31T23:59:59Z"),
}

test("資格・操作・全経路引数・本文の対象と期限を一つの許可で照合する", () => {
  const scopes = new AgentWriteScopesValue({ json: JSON.stringify([rule]) })
  expect(scopes.match(request)).toBeDefined()
  const denials: Partial<Parameters<AgentWriteScopesValue["match"]>[0]>[] = [
    { credentialId: null },
    { credentialId: "other" },
    { operation: "DELETE /records/:group" },
    { params: {} },
    { params: { group: "other" } },
    { params: { group: "g", extra: "x" } },
    { body: undefined },
    { body: { id: "other" } },
    { now: new Date(rule.expires_at) },
  ]
  for (const change of denials) {
    expect(scopes.match({ ...request, ...change })).toBeUndefined()
  }
})

test("空・不正な設定や未知の項目は許可として使わない", () => {
  for (const json of [
    "",
    "null",
    "[]",
    JSON.stringify([rule, {}]),
    JSON.stringify([{ ...rule, other: true }]),
    JSON.stringify([{ ...rule, expires_at: "invalid" }]),
  ]) {
    expect(new AgentWriteScopesValue({ json }).match(request)).toBeUndefined()
  }
})

test("人の代理は機械資格を使えず、本人とセッションの両方を照合する", () => {
  const delegated = {
    account_id: "owner",
    session_family_id: "family",
    operation: rule.operation,
    params: rule.params,
    expires_at: rule.expires_at,
  }
  const scopes = new AgentWriteScopesValue({ json: JSON.stringify([delegated]) })
  const actor = {
    ...request,
    credentialId: null,
    delegation: { accountId: "owner", sessionFamilyId: "family" },
  }
  expect(scopes.match(actor)).toBeDefined()
  expect(scopes.match(request)).toBeUndefined()
  expect(
    scopes.match({ ...actor, delegation: { ...actor.delegation, accountId: "other" } }),
  ).toBeUndefined()
  expect(
    scopes.match({ ...actor, delegation: { ...actor.delegation, sessionFamilyId: null } }),
  ).toBeUndefined()
  expect(new AgentWriteScopesValue({ json: JSON.stringify([rule]) }).match(actor)).toBeUndefined()
})
