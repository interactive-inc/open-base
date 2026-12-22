import { StartSystemProcedure } from "@open-base/core/system/workflow/application/workflow/start-system-procedure"

type ProcedureStartPort = Readonly<{
  readonly execute: StartSystemProcedure["execute"]
}>

export const OpenProcedureStart: new (
  ...args: ConstructorParameters<typeof StartSystemProcedure>
) => ProcedureStartPort = StartSystemProcedure
