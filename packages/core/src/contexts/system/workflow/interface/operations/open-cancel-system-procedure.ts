import { CancelSystemProcedure } from "@open-base/core/system/workflow/application/workflow/cancel-system-procedure"

export type CancelSystemProcedurePort = Readonly<{
  readonly execute: CancelSystemProcedure["execute"]
}>

export const OpenCancelSystemProcedure: new (
  ...args: ConstructorParameters<typeof CancelSystemProcedure>
) => CancelSystemProcedurePort = CancelSystemProcedure
