import { StartSystemProcedure } from "@open-base/core/system/workflow/application/workflow/start-system-procedure"

export type ProcedureStartPort = Pick<StartSystemProcedure, "run">

export function openProcedureStart(
  ...args: ConstructorParameters<typeof StartSystemProcedure>
): ProcedureStartPort {
  const target = new StartSystemProcedure(...args)
  return Object.freeze({
    run: target.run.bind(target),
  })
}
