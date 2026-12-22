import { buildCompanyAccountProfileDisplayNameUpdate } from "@/lib/company/operations/build-company-account-profile-display-name-update"
import { buildCompanyAccountProfileUpsert } from "@/lib/company/operations/build-company-account-profile-upsert"
import { hasCompanyAccountEmployeeLink } from "@/lib/company/operations/has-company-account-employee-link"
import { BuildCompanyAccountProfileRename } from "@open-base/core/company/profile/interface/operations/build-company-account-profile-rename"
import { readCompanyAccountProfile } from "@/lib/company/operations/read-company-account-profile"
import { createCompanyAssignmentResourceTestContext } from "@/lib/company/test/company-assignment-resource.test-support"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"

test("Account の表示名を作成・改名・更新し、保存値と正本の表示名、従業員との紐付けを読む", async () => {
  const f = await createCompanyAssignmentResourceTestContext()
  const database = drizzle(f.database)
  const accountId = zAccountId.parse("65205368-2ec8-4da3-82ec-42a667b80eee")
  await f.database
    .prepare(
      `INSERT INTO system_accounts (id, status, token_version, created_at, updated_at)
       VALUES (?1, 'active', 0, 0, 0)`,
    )
    .bind(accountId)
    .run()

  // 名前が空なら email を表示名にする。
  await database.batch([
    buildCompanyAccountProfileUpsert(database, {
      accountId,
      name: "  ",
      email: "you@example.com",
      now: new Date(1_000),
    }),
  ])
  expect(await readCompanyAccountProfile(f.context, { accountId })).toEqual({
    name: null,
    storedDisplayName: "you@example.com",
    updatedAt: 1_000,
  })

  await f.database.batch([
    new BuildCompanyAccountProfileRename(f.context).execute({
      accountId,
      name: "Renamed Person",
      now: new Date(2_000),
    }),
  ])
  expect(await readCompanyAccountProfile(f.context, { accountId })).toMatchObject({
    storedDisplayName: "Renamed Person",
    updatedAt: 2_000,
  })

  await database.batch([
    buildCompanyAccountProfileDisplayNameUpdate(database, {
      accountId,
      displayName: "Updated Person",
      updatedAt: new Date(3_000),
    }),
  ])
  expect(
    await readCompanyAccountProfile(f.context, {
      accountId,
      projection: { now: new Date("2030-06-01T00:00:00.000Z"), timeZone: "Asia/Tokyo" },
    }),
  ).toEqual({ name: "Updated Person", storedDisplayName: "Updated Person", updatedAt: 3_000 })

  expect(
    await readCompanyAccountProfile(f.context, {
      accountId: zAccountId.parse("5d9189de-afda-44ce-a48c-eefa47fb97c2"),
    }),
  ).toBeUndefined()
  expect(await hasCompanyAccountEmployeeLink({ database, accountId })).toBe(false)
  expect(
    await hasCompanyAccountEmployeeLink({
      database,
      accountId: zAccountId.parse(f.creator.accountId),
    }),
  ).toBe(true)
})
