import { ResolveLiveEmployeeAccessAdapter } from "@open-base/core/company/workforce/infrastructure/adapters/employee/resolve-live-employee-access.adapter"

export type EmployeeAccessPort = Pick<
  ResolveLiveEmployeeAccessAdapter,
  "resolveLiveEmployeeAccess" | "resolveMany"
>

export function openEmployeeAccess(
  ...args: ConstructorParameters<typeof ResolveLiveEmployeeAccessAdapter>
): EmployeeAccessPort {
  const target = new ResolveLiveEmployeeAccessAdapter(...args)
  return Object.freeze({
    resolveLiveEmployeeAccess: target.resolveLiveEmployeeAccess.bind(target),
    resolveMany: target.resolveMany.bind(target),
  })
}
