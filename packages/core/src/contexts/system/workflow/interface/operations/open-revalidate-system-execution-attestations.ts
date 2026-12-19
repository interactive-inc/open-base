import { RevalidateSystemExecutionAttestationsAdapter } from "@open-base/core/system/workflow/infrastructure/adapters/workflow/revalidate-system-execution-attestations.adapter"

export type RevalidateSystemExecutionAttestationsPort = Pick<
  RevalidateSystemExecutionAttestationsAdapter,
  "prepare"
>

export function openRevalidateSystemExecutionAttestations(
  ...args: ConstructorParameters<typeof RevalidateSystemExecutionAttestationsAdapter>
): RevalidateSystemExecutionAttestationsPort {
  const target = new RevalidateSystemExecutionAttestationsAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
