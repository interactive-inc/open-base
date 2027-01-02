import type { ProcedureDefinitionEntity } from "@open-base/core/approval/workflow/domain/entities/procedure-definition.entity"

/** 申請に使う手続きの版と、承認後に行う操作を様式と一緒に返す。 */
export function applicationTemplateSummary(definition: ProcedureDefinitionEntity) {
  return {
    code: definition.key,
    revision: definition.revision,
    completion_operation_key: definition.completionOperationKey,
    name: definition.title,
    category: definition.category,
    description: definition.description,
  }
}
