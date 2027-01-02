import { ConflictError } from "@open-base/core/lib/errors"

/** 渡した外部リンクが別々の組織に付いている。どれかを選ばず、何も書かない。 */
export class OrganizationAmbiguousError extends ConflictError {
  constructor(readonly organizationIds: readonly string[]) {
    super("organization_ambiguous")

    this.name = "OrganizationAmbiguousError"
  }
}
