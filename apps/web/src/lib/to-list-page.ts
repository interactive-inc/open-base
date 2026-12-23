/** 一覧の件数の既定。 */
const DEFAULT_LIMIT = 50

const MAX_LIMIT = 100

/**
 * SQLite/D1 の OFFSET は 32bit 符号付き整数が上限。Number.MAX_SAFE_INTEGER を渡すと
 * ドライバでオーバーフローするため、現実的な上限に丸める。
 */
const MAX_OFFSET = 2_147_483_647

type Props = Readonly<{ limit: string | undefined; offset: string | undefined }>

/**
 * クエリ文字列を [min, max] の整数に丸める。未指定・非整数・混在文字列・min 未満は fallback。
 * Number.parseInt は "50abc" を 50 と貪欲に解釈するため、Number() + isInteger で厳密に判定する。
 */
function toBoundedInt(raw: string | undefined, fallback: number, min: number, max: number) {
  if (raw === undefined) {
    return fallback
  }

  const parsed = Number(raw)

  if (Number.isInteger(parsed) === false || parsed < min) {
    return fallback
  }

  return parsed > max ? max : parsed
}

/**
 * 一覧の問い合わせの件数と開始位置を決める。範囲の外の値は断らずに丸める。
 * 件数の 0 は空の一覧ではなく既定に戻し、開始位置の 0 は正しい値として保つ。
 */
export function toListPage(props: Props) {
  return {
    limit: toBoundedInt(props.limit, DEFAULT_LIMIT, 1, MAX_LIMIT),
    offset: toBoundedInt(props.offset, 0, 0, MAX_OFFSET),
  }
}
