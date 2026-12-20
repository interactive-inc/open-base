import type { JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"

/**
 * 通報の中身、通報者が足した情報、担当者の版の理由、記録の本文、除外の理由を暗号化し、開く接続点。合成側が配備の鍵
 * （`WHISTLEBLOWING_CONTENT_KEYS`）から作って渡す。鍵が無いか違えば、書き込みを断り、読み取りは失敗を返して平文を返さない。
 */
export type WhistleblowingContentSealer = JsonSealerPort

/** 暗号化した項目を読み書きする文脈。 */
export type WhistleblowingContentContext = Readonly<{ contents: WhistleblowingContentSealer }>
