/**
 * 案件詳細の取得結果の分類（DB・ネットワーク・ブラウザAPI非依存の純粋関数）。
 *
 * 目的: 取得エラーを「すべて404」にせず、次を区別する。
 *  ・unauthenticated … ログインが必要（未ログイン・セッション切れ・JWT期限切れ）→ ログイン画面へ（戻り先付き）
 *  ・not_found       … 案件が存在しない、または閲覧権限がない（RLSで見えない）→ 404。
 *                      権限なしと不存在は区別しない（案件の存在を漏らさないため）
 *  ・transient       … 通信エラー・Supabase側の一時的なエラー・タイムアウト → 404にせず再試行を案内
 *  ・unknown         … 上記以外の予期しないエラー → 404にせず、再試行できるエラー表示（内容は画面に出さない）
 *
 * node --test から読み込めるよう、他ファイルへの値importは持たない自己完結のファイル。
 */

export type CaseFetchOutcome = 'unauthenticated' | 'not_found' | 'transient' | 'unknown'

export interface CaseFetchErrorLike {
  status?: number | null
  code?: string | null
  message?: string | null
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** URLの案件IDが UUID 形式か（不正な形式はDBへ問い合わせず 404 にする） */
export function isValidCaseId(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

const TRANSIENT_MESSAGE_RE =
  /fetch failed|failed to fetch|network|timeout|timed out|econnreset|econnrefused|enotfound|socket hang up|temporarily unavailable|bad gateway|gateway time-?out|service unavailable/i

/**
 * Supabase(PostgREST) の取得エラーを分類する。
 * error が無い場合は呼び出し側で「行なし＝not_found」を判定する（ここには来ない想定）。
 */
export function classifyCaseFetchError(err: CaseFetchErrorLike | null | undefined): CaseFetchOutcome {
  if (!err) return 'unknown'
  const status = typeof err.status === 'number' ? err.status : null
  const code = typeof err.code === 'string' ? err.code : ''
  const message = typeof err.message === 'string' ? err.message : ''

  // 認証（JWT期限切れ・無効）
  if (status === 401 || code === 'PGRST301' || code === 'PGRST302' || /jwt (expired|invalid)/i.test(message)) {
    return 'unauthenticated'
  }

  // 権限なし（RLS）・存在しない・IDの形式不正 → 存在を漏らさず 404 と同じ扱い
  if (
    status === 403 ||
    status === 404 ||
    status === 406 ||
    code === '42501' || // insufficient_privilege
    code === 'PGRST116' || // 0行（.single() 使用時）
    code === '22P02' // invalid_text_representation（UUID形式不正）
  ) {
    return 'not_found'
  }

  // 一時的な障害（通信・タイムアウト・サーバー側5xx・レート制限・接続系）
  if (
    status === 0 ||
    status === 408 ||
    status === 429 ||
    (status !== null && status >= 500) ||
    code === '57014' || // query_canceled（statement timeout）
    code.startsWith('08') || // connection_exception
    code === 'PGRST000' || // DB接続エラー
    code === 'PGRST001' ||
    code === 'PGRST002' || // スキーマキャッシュ未取得
    code === 'PGRST003' || // プールのタイムアウト
    TRANSIENT_MESSAGE_RE.test(message)
  ) {
    return 'transient'
  }

  return 'unknown'
}

export interface AuthErrorLike {
  name?: string | null
  status?: number | null
  message?: string | null
}

/**
 * Supabase Auth の getUser() エラーが「一時的な通信・サーバー障害」か。
 *  true  … ログイン状態を判定できなかっただけ（未ログインとは断定できない）→ ログイン画面へ飛ばさない
 *  false … セッションなし・期限切れ・無効（本当に再認証が必要）
 */
export function isTransientAuthError(err: AuthErrorLike | null | undefined): boolean {
  if (!err) return false
  const status = typeof err.status === 'number' ? err.status : null
  const name = typeof err.name === 'string' ? err.name : ''
  const message = typeof err.message === 'string' ? err.message : ''
  if (name === 'AuthSessionMissingError') return false
  if (name === 'AuthRetryableFetchError') return true
  if (status !== null && status >= 500) return true
  if (status === 408 || status === 429) return true
  if (status === 0) return true
  if (status === null && TRANSIENT_MESSAGE_RE.test(message)) return true
  return false
}
