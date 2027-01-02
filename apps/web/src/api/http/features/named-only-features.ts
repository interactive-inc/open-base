/**
 * 健康と安全衛生、給与、自社と取引先の口座、通報、取引前の確認のように、漏れたら取り消せない記録を持つ業務。`all` では有効にせず、名前を挙げた
 * ときだけ有効にする。誤った操作は承認と訂正で戻せるので、危険度の高さだけでは加えない。
 */
export const namedOnlyFeatures: ReadonlySet<string> = new Set([
  "accident",
  "bank-account",
  "cash",
  "committee",
  "health",
  "payroll",
  "screening",
  "whistleblowing",
])
