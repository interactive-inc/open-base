import { readSchemaSql } from "@open-base/core/lib/database/schema.test-support"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"

/** System の添付機能だけを検証できる、製品 migration 非依存のローカルD1を作る。 */
export function createSystemAttachmentTestDatabase(): Promise<D1Database> {
  const coreSchema = readSchemaSql("system-core.sql")
  const attachmentSchema = readSchemaSql("system-attachment.sql")
  const integrationSchema = readSchemaSql("system-integration.sql")
  const principalSchema = readSchemaSql("system-principal.sql")

  const workflowSchema = readSchemaSql("system-workflow.sql")
  const procedureSchema = readSchemaSql("system-procedure.sql")
  return createLocalD1Database({
    schema: `${coreSchema}\n${integrationSchema}\n${principalSchema}\n${attachmentSchema}\n${workflowSchema}\n${procedureSchema}`,
  })
}
