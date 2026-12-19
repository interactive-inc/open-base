import { ResolveActiveSystemAccountIdAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/resolve-active-system-account-id.adapter"

export function resolveActiveSystemAccountId(
  context: ConstructorParameters<typeof ResolveActiveSystemAccountIdAdapter>[0],
  ...input: Parameters<ResolveActiveSystemAccountIdAdapter["resolveActiveSystemAccountId"]>
): ReturnType<ResolveActiveSystemAccountIdAdapter["resolveActiveSystemAccountId"]> {
  return new ResolveActiveSystemAccountIdAdapter(context).resolveActiveSystemAccountId(...input)
}
