import { expect, test } from "vitest"
import { deleteOrganization } from "@open-base/core/external/organization/application/delete-organization"

const id = crypto.randomUUID()
const command = { id, expected_revision: 2 }
const unreferenced = {} as D1PreparedStatement

function fake(
  result:
    | { id: string; deleted_revisions: number }
    | "catalog_record_unavailable"
    | "catalog_revision_conflict"
    | "catalog_record_referenced"
    | "reference_unavailable" = { id, deleted_revisions: 2 },
) {
  const deleted: unknown[] = []
  const context = {
    organizations: {
      delete: async (command: unknown, references: readonly D1PreparedStatement[]) => {
        deleted.push({ command, references })
        return result
      },
    },
  }
  return { context, deleted }
}

test("理由も参照の確かめも削除と同じバッチに並べて、全ての版ごと消す", async () => {
  const { context, deleted } = fake()
  expect(
    await deleteOrganization(context, command, { unreferenced: () => [unreferenced] }),
  ).toEqual({
    id,
    deleted_revisions: 2,
  })
  expect(deleted).toEqual([{ command, references: [unreferenced] }])
})

test("無い記録、古い版、参照が残る記録を符号で分ける", async () => {
  expect(
    await deleteOrganization(fake("catalog_record_unavailable").context, command, {
      unreferenced: () => [unreferenced],
    }),
  ).toBe("organization_not_found")
  expect(
    await deleteOrganization(fake("catalog_revision_conflict").context, command, {
      unreferenced: () => [unreferenced],
    }),
  ).toBe("organization_revision_conflict")
  expect(
    await deleteOrganization(fake("catalog_record_referenced").context, command, {
      unreferenced: () => [unreferenced],
    }),
  ).toBe("organization_referenced")
  expect(
    await deleteOrganization(fake("reference_unavailable").context, command, {
      unreferenced: () => [unreferenced],
    }),
  ).toBe("organization_referenced")
  await expect(
    deleteOrganization(
      fake().context,
      { id: "not-a-uuid", expected_revision: 1 },
      { unreferenced: () => [unreferenced] },
    ),
  ).rejects.toThrow()
})
