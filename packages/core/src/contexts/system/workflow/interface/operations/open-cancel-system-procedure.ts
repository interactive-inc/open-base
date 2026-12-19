import { CancelSystemProcedure } from "@open-base/core/system/workflow/application/workflow/cancel-system-procedure"

export type CancelSystemProcedurePort = Pick<CancelSystemProcedure, "run">

export function openCancelSystemProcedure(
  ...args: ConstructorParameters<typeof CancelSystemProcedure>
): CancelSystemProcedurePort {
  const target = new CancelSystemProcedure(...args)
  return Object.freeze({
    run: target.run.bind(target),
  })
}
