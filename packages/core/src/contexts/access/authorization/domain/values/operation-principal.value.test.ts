import { OperationPrincipalValue } from "@open-base/core/access/authorization/domain/values/operation-principal.value"
import { expect, test } from "vitest"

test.each([
  ["human", false, "human"],
  ["human", true, "delegated_agent"],
  ["ai", false, "autonomous_agent"],
  ["ai", true, "autonomous_agent"],
  [null, false, "anonymous"],
  [null, true, "anonymous"],
] as const)("アカウント %s、代理 %s は %s", (accountKind, delegated, kind) => {
  expect(new OperationPrincipalValue({ accountKind, delegated }).kind).toBe(kind)
})

test.each([
  ["connector", "service"],
  ["service", "service"],
  ["agent", "autonomous_agent"],
  [null, "autonomous_agent"],
] as const)(
  "機械用の種類 %s は %s。人のアカウントがあっても本人にならない",
  (machineKind, kind) => {
    const authentication = { machineKind, accountKind: "human" as const, delegated: false }
    expect(new OperationPrincipalValue(authentication).kind).toBe(kind)
  },
)
