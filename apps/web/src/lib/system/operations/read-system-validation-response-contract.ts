import {
  zAppValidationIssue,
  zAppDefaultZodValidationError,
  zAppStructuredValidationError,
} from "@/lib/system/models/validation-error"

export function readSystemValidationResponseContract() {
  return {
    issue: zAppValidationIssue,
    defaultError: zAppDefaultZodValidationError,
    structuredError: zAppStructuredValidationError,
  }
}
