import { z } from "zod"
import { OrganizationRelationChangeValue } from "@open-base/core/external/organization/domain/values/organization-relation-change.value"

const id = z.uuid().lowercase()

/**
 * 組織どうしの関係の一つの版。`from` の組織が、`to` の団体の会員（`member_of`）、別の法人である `to` の親会社
 * （`parent_of`）、同じ法人である `to` の支店（`branch_of`）のどれかであることを表す。期間は始まりの日を含み終わりの日を含まない。始まりの日が分からないときと、関係が続いているときの
 * 終わりの日は null にする。
 */
export const organizationRelationInputSchema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    from_organization_id: id,
    to_organization_id: id,
    kind: z.enum(["member_of", "parent_of", "branch_of"]),
    starts_on: z.iso.date().nullable(),
    ends_on: z.iso.date().nullable(),
    note: z.string().trim().min(1).nullable(),
  })
  .refine(OrganizationRelationChangeValue.isWellFormed, "invalid organization relation")
