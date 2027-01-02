import { SystemMachineCredentialEntity } from "@open-base/core/access/identity/domain/entities/system-machine-credential.entity"
import { describe, expect, test } from "vitest"

const createdAt = new Date("2026-08-31T00:00:00.000Z")
const usedAt = new Date("2026-08-31T00:01:00.000Z")

function createCredential(): SystemMachineCredentialEntity {
  const credential = SystemMachineCredentialEntity.create({
    id: "credential:1",
    principalId: "706562a0-8521-4b2d-81db-70207dd894b4",
    name: "automation",
    secretHash: "a".repeat(64),
    status: "active",
    createdAt,
    updatedAt: createdAt,
    expiresAt: new Date("2026-09-01T00:00:00.000Z"),
    lastUsedAt: null,
    revokedAt: null,
  })
  if (credential instanceof Error) {
    throw credential
  }

  return credential
}

describe("SystemMachineCredentialEntity", () => {
  test("利用時刻と失効を単調なcredential lifecycleとして記録する", () => {
    const credential = createCredential()
    const used = credential.recordUse(usedAt)
    if (used instanceof Error) {
      throw used
    }
    const revoked = used.revoke(new Date("2026-08-31T00:02:00.000Z"))
    if (revoked instanceof Error) {
      throw revoked
    }

    expect(used.lastUsedAt).toEqual(usedAt)
    expect(revoked.status).toBe("revoked")
    expect(revoked.isUsableAt(new Date("2026-08-31T00:03:00.000Z"))).toBe(false)
  })

  test("新しい利用時刻より古い失効要求でも時刻を戻さず失効する", () => {
    const used = createCredential().recordUse(usedAt)
    if (used instanceof Error) {
      throw used
    }
    const revoked = used.revoke(new Date(usedAt.getTime() - 1000))
    if (revoked instanceof Error) {
      throw revoked
    }
    expect(revoked.status).toBe("revoked")
    expect(revoked.updatedAt).toEqual(usedAt)
    expect(revoked.revokedAt).toEqual(usedAt)
    expect(revoked.lastUsedAt).toEqual(usedAt)
    expect(revoked.revoke(createdAt)).toBe(revoked)
  })

  test("作成前の時刻で有効な資格を失効させない", () => {
    expect(createCredential().revoke(new Date(createdAt.getTime() - 1))).toBeInstanceOf(Error)
  })

  test("期限切れと時刻逆行を拒否する", () => {
    const credential = createCredential()

    expect(credential.isUsableAt(new Date("2026-09-01T00:00:00.000Z"))).toBe(false)
    expect(credential.recordUse(new Date("2026-08-30T23:59:59.000Z"))).toEqual(
      expect.objectContaining({ reason: "invalid_transition" }),
    )
  })
})

test("停止中・不明な種類・版の不正・連携先の停止は、資格が有効でも断る", () => {
  const active = {
    accountStatus: "active",
    tokenVersion: 0,
    principalKind: "agent",
    connectorStatus: null,
  }
  for (const principalKind of ["agent", "service"]) {
    expect(SystemMachineCredentialEntity.acceptsHolder({ ...active, principalKind })).toBe(true)
  }
  expect(
    SystemMachineCredentialEntity.acceptsHolder({
      ...active,
      principalKind: "connector",
      connectorStatus: "active",
    }),
  ).toBe(true)
  for (const invalid of [
    { accountStatus: "suspended" },
    { principalKind: "human" },
    { principalKind: "unknown" },
    { tokenVersion: -1 },
    { tokenVersion: 0.5 },
    { tokenVersion: Number.NaN },
    { principalKind: "connector" },
    { principalKind: "connector", connectorStatus: "inactive" },
  ]) {
    expect(SystemMachineCredentialEntity.acceptsHolder({ ...active, ...invalid })).toBe(false)
  }
})
