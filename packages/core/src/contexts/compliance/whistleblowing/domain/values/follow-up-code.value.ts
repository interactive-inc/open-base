/** 読み違えやすい I、L、O、U を除いた32文字。 */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
type Props = Readonly<{ normalized: string }>

const BYTES = 20
const LENGTH = (BYTES * 8) / 5

async function sealingKey(idempotencyKey: string) {
  const raw = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`whistleblowing-seal:${idempotencyKey}`),
  )
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"])
}

function toBase64(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes))
}

function fromBase64(value: string) {
  return Uint8Array.from(atob(value), (character) => character.charCodeAt(0))
}

/**
 * 通報者が受け付けの後に状態を確かめ、情報を足すための確認の番号。160ビットの乱数を32文字にし、4文字ごとに
 * ハイフンで区切って一度だけ見せる。保存するのはハッシュだけで、番号そのものは残さない。
 */
export class FollowUpCodeValue {
  readonly normalized
  private constructor(props: Props) {
    this.normalized = props.normalized
    Object.freeze(this)
  }

  /** 新しい番号を作る。乱数は呼び出し側が渡す（試験では決まった値を渡す）。 */
  static generate(random: (length: number) => Uint8Array): FollowUpCodeValue {
    const bytes = random(BYTES)

    if (bytes.length !== BYTES) {
      throw new Error("follow-up code needs 20 random bytes")
    }

    let bits = 0
    let value = 0
    let normalized = ""

    for (const byte of bytes) {
      value = (value << 8) | byte
      bits += 8

      while (bits >= 5) {
        normalized += ALPHABET[(value >>> (bits - 5)) & 31]
        bits -= 5
      }

      value &= (1 << bits) - 1
    }

    return new FollowUpCodeValue({ normalized })
  }

  /**
   * 通報者が入力した番号を読む。大文字と小文字、ハイフンと空白の違いを許し、紛らわしい文字は読み替える。
   * 形が合わなければ null を返す。
   */
  static parse(input: string): FollowUpCodeValue | null {
    const normalized = input
      .toUpperCase()
      .replace(/[\s-]/gu, "")
      .replace(/[IL]/gu, "1")
      .replace(/O/gu, "0")

    if (normalized.length !== LENGTH) {
      return null
    }

    for (const character of normalized) {
      if (!ALPHABET.includes(character)) {
        return null
      }
    }

    return new FollowUpCodeValue({ normalized })
  }

  /** 通報者に見せる形。 */
  display() {
    return this.normalized.match(/.{4}/gu)!.join("-")
  }

  /** 保存と照合に使うSHA-256の16進数。番号は160ビットの乱数なので、総当たりで元に戻せない。 */
  async digest() {
    return FollowUpCodeValue.sha256Hex(this.normalized)
  }

  /**
   * 冪等キーから作った鍵で番号を暗号化する。最初の応答が届かなかった再送にだけ同じ番号を返すために、冪等キーの期限
   * まで残す。鍵は冪等キーを知る送り手だけが作れ、保存するのは冪等キーのハッシュだけなので、表を読めても番号は
   * 戻せない。
   */
  async seal(idempotencyKey: string) {
    const iv = crypto.getRandomValues(new Uint8Array(12))

    const sealed = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        await sealingKey(idempotencyKey),
        new TextEncoder().encode(this.normalized),
      ),
    )

    return `${toBase64(iv)}.${toBase64(sealed)}`
  }

  /** `seal` で暗号化した番号を同じ冪等キーで戻す。鍵が違えば、形が崩れていれば null を返す。 */
  static async unseal(sealed: string, idempotencyKey: string) {
    const parts = sealed.split(".")
    const iv = parts[0]
    const body = parts[1]

    if (!iv || !body) {
      return null
    }

    try {
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: fromBase64(iv) },
        await sealingKey(idempotencyKey),
        fromBase64(body),
      )

      return FollowUpCodeValue.parse(new TextDecoder().decode(plain))
    } catch {
      return null
    }
  }

  /** 文字列のSHA-256の16進数。冪等キーと本文の照合にも使う。 */
  static async sha256Hex(value: string) {
    const bytes = new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)),
    )

    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
  }
}
