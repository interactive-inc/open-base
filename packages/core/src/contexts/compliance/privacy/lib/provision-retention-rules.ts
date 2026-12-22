import { type PrivacyRecordingMethod } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"

/**
 * 第三者提供と受領の記録を保存する年数。個人情報の保護に関する法律施行規則（平成二十八年個人情報保護委員会規則第三号）
 * の21条（提供）と25条（受領）による。契約書などで代えた記録（19条3項、23条3項）は最後の提供か受領の日から1年、一括
 * して作った記録（19条2項ただし書、23条2項ただし書）は最後の日から3年、それ以外は3年。
 */
const PROVISION_RETENTION_YEARS: Readonly<Record<PrivacyRecordingMethod, number>> = {
  contract: 1,
  bulk: 3,
  each: 3,
}

/**
 * 記録を保存する最後の日。最後の提供か受領の日に年数を足した同じ月日にする。法の「起算して一年を経過する日」より
 * 一日長く、短く数えて早く消すことを避ける。2月29日は翌年の3月1日にし、SQLiteの `date(x, '+N years')` と同じ値になる。
 * 提供のたびに作る記録は、提供の日（記録を作る日）から数える。
 */
function provisionRetainUntil(method: PrivacyRecordingMethod, lastProvidedOn: string) {
  const value = new Date(`${lastProvidedOn}T00:00:00Z`)
  value.setUTCFullYear(value.getUTCFullYear() + PROVISION_RETENTION_YEARS[method])
  return value.toISOString().slice(0, 10)
}
export const provisionRetentionRules = Object.freeze({
  PROVISION_RETENTION_YEARS,
  provisionRetainUntil,
})
