import type { DBAdapter } from "better-auth"
import { ensureAuthUser } from "./ensure-auth-user.ts"
import type { FindPasswordSignInAccount } from "@open-base/core/system/identity/interface/queries/find-password-sign-in-account"

/** Systemの現在の資格情報を認証基盤へ同期し、失効した資格情報を削除する。 */
export async function syncPasswordCredential(
  props: Readonly<{
    accounts: FindPasswordSignInAccount
    adapter: DBAdapter
    email: string
  }>,
): Promise<void> {
  const email = props.email
  const adapter = props.adapter
  const identity = await props.accounts.execute({ email })
  if (identity instanceof Error) {
    throw identity
  }
  if (identity === null) {
    const user = await adapter.findOne<{ id: string }>({
      model: "user",
      where: [{ field: "email", value: email }],
    })
    if (user !== null) {
      await adapter.deleteMany({
        model: "account",
        where: [
          { field: "userId", value: user.id },
          { field: "providerId", value: "credential" },
        ],
      })
    }
    return
  }
  await ensureAuthUser(
    {
      context: {
        adapter,
        internalAdapter: {
          findUserById: (id) =>
            adapter.findOne({ model: "user", where: [{ field: "id", value: id }] }),
        },
      },
    },
    identity,
  )
  const where = [
    { field: "userId", value: identity.accountId },
    { field: "providerId", value: "credential" },
  ]
  const data = {
    accountId: identity.accountId,
    password: identity.passwordHash,
    updatedAt: new Date(),
  }
  const existing = await adapter.findOne<{ id: string }>({ model: "account", where })
  if (existing !== null) {
    await adapter.update({
      model: "account",
      where: [{ field: "id", value: existing.id }],
      update: data,
    })
    return
  }
  try {
    await adapter.create({
      model: "account",
      forceAllowId: true,
      data: {
        ...data,
        id: identity.accountId,
        userId: identity.accountId,
        providerId: "credential",
        createdAt: data.updatedAt,
      },
    })
  } catch (error) {
    const raced = await adapter.findOne<{ id: string }>({ model: "account", where })
    if (raced === null) {
      throw error
    }
    await adapter.update({
      model: "account",
      where: [{ field: "id", value: raced.id }],
      update: data,
    })
  }
}
