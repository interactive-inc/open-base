import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemDatabase } from "@open-base/core/lib/database/system-database"
import { systemAuthenticationAttempts } from "@open-base/core/database/schema/system/identity/system-core"
import { LoginRateLimitKeyValue } from "@open-base/core/system/identity/domain/values/login-rate-limit-key.value"
import { and, count, eq, gt, isNull, lte } from "drizzle-orm"

/**
 * 認証の総当たりを防ぐ試行回数の上限。
 *
 * 試行を D1 の system_authentication_attempts に 1 行 1 件で記録し、直近 WINDOW_MS (15 分) の行数が
 * 上限に達したら拒否する。全 isolate が同じ表を見る。入口は三つある。
 *
 * 1. isLimited と record。パスワードの再設定の要求が使う。上限を確かめてから、毎回の要求を 1 件として記録する。
 *
 * 2. recordAndCheck と resetForIdentifier。機械の資格からセッションを作る入口が使う。IP と識別子の組、識別子、IP の
 *    三つの範囲で数える。自分の試行の行を先に入れてから同じ db.batch で数えるので、並行した要求が
 *    同時に上限の判定を通り抜けることがない。
 *
 * 3. recordAndCheckPasswordReauthentication と resetPasswordReauthentication。サインイン済みの本人が
 *    パスワードを再入力する操作を、Account ごとに数える。
 *
 * 2 と 3 で上限に達した要求は、自分の行を削除して拒否する。拒否が続いても期間は延びず、最後に許可した
 * 試行から WINDOW_MS が過ぎれば回復する。
 *
 * 2 は表に記録できない入力を DB の操作の前に拒否する。identifier の上限 2048 文字と ip の上限 255 文字は、
 * 記録の制約違反を障害として扱わないよう schema の CHECK に揃える。
 * SQLite の length() は最初の NUL までしか数えないので、NUL を含む値も CHECK に入らないものとして拒否する。
 *
 * DB の障害では拒否せずに通す。資格の検証も同じ DB を読むので、障害のときに認証を通り抜けることはない。
 * そのため失敗は Error で返さず、ログに残して続ける。
 */

const WINDOW_MS = 15 * 60 * 1000
const MAX_ATTEMPTS = 10

type Db = SystemDatabase

export class LoginRateLimitAdapter {
  constructor(private readonly c: Context) {}

  isLimited(props: Readonly<{ key: string; now?: number }>): Promise<boolean> {
    return isLoginRateLimited(
      this.c.var.database,
      props.key,
      props.now ?? this.c.var.now().getTime(),
    )
  }

  record(props: Readonly<{ key: string; now?: number }>): Promise<void> {
    return recordLoginAttempt(
      this.c.var.database,
      this.c.var.uuid,
      props.key,
      props.now ?? this.c.var.now().getTime(),
    )
  }

  recordAndCheck(
    props: Readonly<{ identifier: string; ip: string | null; now?: number }>,
  ): Promise<LoginRateLimitGateResult> {
    return recordAndCheckLoginAttempt(
      this.c.var.database,
      this.c.var.uuid,
      props.identifier,
      props.ip,
      props.now ?? this.c.var.now().getTime(),
    )
  }

  resetForIdentifier(props: Readonly<{ identifier: string }>): Promise<void> {
    return resetLoginAttemptsForIdentifier(this.c.var.database, props.identifier)
  }

  recordAndCheckPasswordReauthentication(
    props: Readonly<{ accountId: string; now?: number }>,
  ): Promise<LoginRateLimitGateResult> {
    return recordAndCheckPasswordReauthenticationAttempt(
      this.c.var.database,
      this.c.var.uuid,
      LoginRateLimitKeyValue.passwordReauthentication(props.accountId).toString(),
      props.now ?? this.c.var.now().getTime(),
    )
  }

  resetPasswordReauthentication(props: Readonly<{ accountId: string }>): Promise<void> {
    return resetPasswordReauthenticationAttempts(
      this.c.var.database,
      LoginRateLimitKeyValue.passwordReauthentication(props.accountId).toString(),
    )
  }
}

function toIpPart(ip: string | null): string {
  return ip !== null && ip.length > 0 ? ip : "anonymous"
}

/** 試行の表の CHECK (1 文字以上 maxLength 文字以下) に入る値か。NUL を含む値は SQLite の length() で短く数えられる。 */
function isRecordableAttemptText(value: string, maxLength: number): boolean {
  return value.length >= 1 && value.length <= maxLength && !value.includes("\u0000")
}

/**
 * 直近の期間の試行の数が上限に達していれば true (拒否) を返す。行の追加と削除はしない。
 * DB の障害では false を返す。
 */
async function isLoginRateLimited(db: Db, key: string, now: number): Promise<boolean> {
  try {
    const rows = await db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, key),
          gt(systemAuthenticationAttempts.attemptedAt, new Date(now - WINDOW_MS)),
        ),
      )

    const total = rows[0]?.total ?? 0

    return total >= MAX_ATTEMPTS
  } catch {
    console.error("login rate limit check failed")

    return false
  }
}

/**
 * 試行を 1 件記録し、同じキーの期間を過ぎた行を削除する。表全体の掃除はしない。
 */
async function recordLoginAttempt(
  db: Db,
  uuid: () => string,
  key: string,
  now: number,
): Promise<void> {
  try {
    await db.insert(systemAuthenticationAttempts).values({
      id: uuid(),
      identifier: key,
      attemptedAt: new Date(now),
    })

    await db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, key),
          lte(systemAuthenticationAttempts.attemptedAt, new Date(now - WINDOW_MS)),
        ),
      )
  } catch {
    console.error("login rate limit record failed")
  }
}

/**
 * 識別子だけで数える上限。IP を分散させた一つの Account への総当たりを抑える。複数の拠点から使う本人の
 * 入力の誤りを締め出さないよう、IP と識別子の組の 2 倍にする。
 */
const MAX_ATTEMPTS_PER_ACCOUNT = MAX_ATTEMPTS * 2

/**
 * IP だけで数える上限。一つの IP から識別子を変えながら試す総当たりを抑える。同じ IP を共有する
 * 複数の利用者が失敗し得るので、ほかの範囲より緩くする。
 */
const MAX_ATTEMPTS_PER_IP = 50

type LoginRateLimitGateResult = { limited: boolean }

/**
 * 資格を検証する前に呼ぶ。試行の行を入れ、同じ db.batch の中で、IP と識別子の組、識別子、IP の
 * 三つの範囲を自分の行を含めて数える。batch は一つの実行単位なので、ほかの要求の書き込みは割り込まない。
 *
 * どれかの範囲が上限を超えたら、自分の行だけを削除して limited: true を返す。呼び出し側は資格を検証しない。
 * 超えなければ行を残して limited: false を返す。検証に失敗したら、この行がそのまま 1 件として残る。
 * 成功したら呼び出し側が resetForIdentifier で識別子の行を削除する。
 *
 * 識別子は呼び出し側が正規化してから渡す。DB の障害では limited: false を返す。
 */
async function recordAndCheckLoginAttempt(
  db: Db,
  uuid: () => string,
  identifier: string,
  ip: string | null,
  now: number,
): Promise<LoginRateLimitGateResult> {
  const ipPart = toIpPart(ip)
  if (!isRecordableAttemptText(identifier, 2048) || !isRecordableAttemptText(ipPart, 255)) {
    return { limited: true }
  }
  const id = uuid()
  const attemptedAt = new Date(now)
  const windowStart = new Date(now - WINDOW_MS)

  try {
    const insert = db
      .insert(systemAuthenticationAttempts)
      .values({ id, identifier, ip: ipPart, attemptedAt })
    const pairCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          eq(systemAuthenticationAttempts.ip, ipPart),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    const accountCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    const ipCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.ip, ipPart),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    /**
     * 同じ識別子の期間を過ぎた行を削除する。表全体の掃除はしない。
     */
    const cleanup = db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          lte(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )

    const batch2 = await db.batch([insert, pairCount, accountCount, ipCount, cleanup])
    const pairRows = batch2[1]
    const accountRows = batch2[2]
    const ipRows = batch2[3]

    const pairTotal = pairRows[0]?.total ?? 0
    const accountTotal = accountRows[0]?.total ?? 0
    const ipTotal = ipRows[0]?.total ?? 0

    const limited =
      pairTotal > MAX_ATTEMPTS ||
      accountTotal > MAX_ATTEMPTS_PER_ACCOUNT ||
      ipTotal > MAX_ATTEMPTS_PER_IP

    if (limited) {
      await db.delete(systemAuthenticationAttempts).where(eq(systemAuthenticationAttempts.id, id))
    }

    return { limited }
  } catch {
    console.error("login rate limit gate failed")

    return { limited: false }
  }
}

/**
 * 資格の検証に成功した識別子の試行の行をすべて削除する。識別子の範囲と、IP と識別子の組の範囲が戻る。
 *
 * 同じ IP からほかの識別子で失敗した行は残す。攻撃者が手持ちの正しい資格で成功して、IP の範囲の数を
 * 減らすことを防ぐ。
 */
async function resetLoginAttemptsForIdentifier(db: Db, identifier: string): Promise<void> {
  try {
    await db
      .delete(systemAuthenticationAttempts)
      .where(eq(systemAuthenticationAttempts.identifier, identifier))
  } catch {
    console.error("login rate limit reset failed")
  }
}

/**
 * サインイン済みの本人がパスワードを再入力する操作を、Account ごとに数える。パスワードを検証する前に呼ぶ。
 *
 * recordAndCheckLoginAttempt と同じく、試行の行を入れてから同じ db.batch で数える。上限を超えたら自分の行だけを
 * 削除して limited: true を返し、呼び出し側は検証しない。
 *
 * 機械の資格の試行とは分けて数える。キーは passwordReauthentication の名前空間に置き、ip を NULL で入れて
 * NULL の行だけを数える。recordAndCheckLoginAttempt は ip を必ず埋める (無ければ anonymous) ので、同じ文字列の
 * 識別子を送られてもここでは数えない。第三者の失敗で本人の再入力が締め出されることはない。
 *
 * 成功したら呼び出し側が resetPasswordReauthentication で行を削除する。失敗と検証中の障害では、この行が
 * 1 件として残る。DB の障害では limited: false を返す。
 */
async function recordAndCheckPasswordReauthenticationAttempt(
  db: Db,
  uuid: () => string,
  identifier: string,
  now: number,
): Promise<LoginRateLimitGateResult> {
  const id = uuid()
  const windowStart = new Date(now - WINDOW_MS)

  try {
    const insert = db
      .insert(systemAuthenticationAttempts)
      .values({ id, identifier, ip: null, attemptedAt: new Date(now) })
    const accountCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          isNull(systemAuthenticationAttempts.ip),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    const cleanup = db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          lte(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )

    const accountRows = (await db.batch([insert, accountCount, cleanup]))[1]
    const limited = (accountRows[0]?.total ?? 0) > MAX_ATTEMPTS

    if (limited) {
      await db.delete(systemAuthenticationAttempts).where(eq(systemAuthenticationAttempts.id, id))
    }

    return { limited }
  } catch {
    console.error("password reauthentication rate limit gate failed")

    return { limited: false }
  }
}

/**
 * パスワードの再入力に成功したら、そのキーの行を削除する。数えるときと同じく ip が NULL の行だけを対象にし、
 * 同じ文字列の識別子で入れたほかの行は残す。
 */
async function resetPasswordReauthenticationAttempts(db: Db, identifier: string): Promise<void> {
  try {
    await db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          isNull(systemAuthenticationAttempts.ip),
        ),
      )
  } catch {
    console.error("password reauthentication rate limit reset failed")
  }
}
