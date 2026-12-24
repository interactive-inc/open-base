import { publicFactory } from "@/api/http/public-factory"

/** /company/capabilities */

const companyCoreCapabilities = [
  "account-employee-link",
  "authority-scope",
  "collective-body",
  "collective-body-membership",
  "company-profile",
  "employee",
  "employment",
  "grade",
  "grade-assignment",
  "job",
  "legal-entity",
  "organization",
  "organizational-office",
  "organizational-authority",
  "office-assignment",
  "officer",
  "person",
  "person-external-account",
  "personnel-action",
  "position",
  "responsibility",
  "responsibility-assignment",
  "site",
  "workplace",
] as const

// @authorization authenticated - capability catalog contains no company data
export const GET = publicFactory.createHandlers((context) =>
  context.json(
    {
      apiVersion: "company/v1" as const,
      capabilities: companyCoreCapabilities,
    },
    200,
  ),
)
