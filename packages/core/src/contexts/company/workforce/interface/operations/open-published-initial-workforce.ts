import { PublishedInitialWorkforceAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/published-initial-workforce.adapter"

export type PublishedInitialWorkforcePort = Pick<PublishedInitialWorkforceAdapter, "prepare">

export function openPublishedInitialWorkforce(
  ...args: ConstructorParameters<typeof PublishedInitialWorkforceAdapter>
): PublishedInitialWorkforcePort {
  const target = new PublishedInitialWorkforceAdapter(...args)
  return Object.freeze({
    prepare: target.prepare.bind(target),
  })
}
