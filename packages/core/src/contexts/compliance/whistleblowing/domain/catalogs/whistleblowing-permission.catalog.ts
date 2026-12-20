/**
 * 担当者の指定と周知の記録を扱う権限。どの権限も通報の中身と通報者を特定させる情報を読ませない。中身に触れられるのは
 * 指定を受けて受諾した担当者の人の本人だけで、権限では与えられない。
 */
export const WHISTLEBLOWING_PERMISSION_KEYS = [
  "whistleblowing:designation:read",
  "whistleblowing:designation:write",
  "whistleblowing:notice:write",
] as const

const DESCRIPTIONS: Readonly<Record<(typeof WHISTLEBLOWING_PERMISSION_KEYS)[number], string>> = {
  "whistleblowing:designation:read":
    "通報と相談の担当者の指定と解除の履歴、周知の記録を参照する。通報の中身は読めない",
  "whistleblowing:designation:write":
    "担当者の指定と解除の案を書き、承認を受けた指定と解除を記録する。通報の中身は読めない",
  "whistleblowing:notice:write": "窓口と担当者を労働者等に周知した記録を残す。通報の中身は読めない",
}

export const WHISTLEBLOWING_PERMISSION_ENTRIES = WHISTLEBLOWING_PERMISSION_KEYS.map((key) => ({
  key,
  category: "whistleblowing",
  featureKey: "whistleblowing",
  description: DESCRIPTIONS[key],
}))
