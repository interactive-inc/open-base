import { InvalidWorkforceIdError } from "@open-base/core/company/kernel/domain/errors"
import {
  type WorkforceId,
  type WorkforceIdKind,
} from "@open-base/core/company/kernel/lib/workforce-id"

const WORKFORCE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/

/** 永続化形式を文字列へ写した後のIDを、Company Domainのopaque IDへ復元する。 */
export function restoreOpaqueWorkforceId<TKind extends WorkforceIdKind>(
  kind: TKind,
  value: string,
): WorkforceId<TKind> {
  if (!WORKFORCE_ID_PATTERN.test(value)) {
    throw new InvalidWorkforceIdError(kind)
  }

  return value as WorkforceId<TKind>
}
