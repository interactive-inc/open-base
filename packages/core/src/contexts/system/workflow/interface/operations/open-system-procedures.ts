import { SystemProcedureRepository } from "@open-base/core/system/workflow/infrastructure/repositories/workflow/system-procedure.repository"

/** System手続の版とlifecycleを読み書きする保存口を開く。 */
export function openSystemProcedures(
  context: ConstructorParameters<typeof SystemProcedureRepository>[0],
) {
  const target = new SystemProcedureRepository(context)
  return Object.freeze({
    find: target.find.bind(target),
    findNumber: target.findNumber.bind(target),
    hasProposals: target.hasProposals.bind(target),
    findMany: target.findMany.bind(target),
    publish: target.publish.bind(target),
    preparePublishStatements: target.preparePublishStatements.bind(target),
    retire: target.retire.bind(target),
  })
}
