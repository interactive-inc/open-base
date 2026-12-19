import { ValidateOrganizationChange } from "@open-base/core/company/organization/lib/workforce/validate-organization-change"

export function validateOrganizationChange(
  context: ConstructorParameters<typeof ValidateOrganizationChange>[0],
  ...input: Parameters<ValidateOrganizationChange["execute"]>
): ReturnType<ValidateOrganizationChange["execute"]> {
  return new ValidateOrganizationChange(context).execute(...input)
}
