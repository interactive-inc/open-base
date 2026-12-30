import { z } from "zod"

/** 申請テンプレート作成・更新（POST /templates, PUT /templates/:code）のレスポンス。id を含む。 */
export const zAppApplicationTemplateDetail = z.object({
  id: z.number().nullable(),
  code: z.string(),
  revision: z.number().int().positive(),
  completion_operation_key: z.string().nullable(),
  name: z.string(),
  category: z.string(),
  description: z.string().nullable(),
  schema_json: z.unknown(),
  approver_roles: z.array(z.string()),
})
