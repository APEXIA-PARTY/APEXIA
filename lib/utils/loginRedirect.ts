/**
 * ログイン後の戻り先（redirectTo）の検証・生成（DB・ネットワーク・ブラウザAPI非依存の純粋関数）。
 *
 * 用途
 *  ・middleware: 未ログインで画面を開いたとき、/login?redirectTo=<元のパス> へ誘導する
 *  ・ログイン画面: URLの redirectTo を検証し、ログイン成功後にそこへ遷移する
 *
 * 方針（外部サイトへのオープンリダイレクト防止）
 *  ・パス部分: 「アプリ内の画面パスの完全一致」だけを許可（下の ALLOWED_PATH_PATTERNS）。
 *    パス部分に %（エンコード）・バックスラッシュ・制御文字・空白・`//` ・`../` が含まれる値は拒否
 *  ・クエリ部分: 既存機能が実際に使うキーだけを、値の形式を検証したうえで残す（許可リスト方式）
 *      /cases           … 案件一覧の検索条件（search・status・media_id・floor_id・year・month・page・sortBy・sortOrder）
 *      /analytics       … 日別問合せタブの条件（view・tab・kind・target・month・day・page）
 *      /cases/<案件ID>  … 「前の画面に戻る」用の from・nav のみ
 *    それ以外のパスのクエリ、未知のキーは捨てる。既知のキーに不正な値があれば全体を拒否する
 *  ・出力は、検証した値から作り直したパスとクエリだけ（入力文字列をそのまま返さない）
 *  ・フラグメント（#）は拒否。同一オリジンであることを URL パースで再確認。長さ制限あり
 *  ・不正なら null（呼び出し側が安全な既定ページへ）
 *
 * クエリの検証規則は、案件詳細の「前の画面に戻る」と共通の detailNavigation.ts を再利用する。
 */
import { sanitizeReturnUrl, isUuid } from './detailNavigation.ts'


export const LOGIN_PATH = '/login'
export const DEFAULT_AFTER_LOGIN_PATH = '/'

const MAX_REDIRECT_LENGTH = 2000
const PLACEHOLDER_ORIGIN = 'http://apexia.invalid'
const UUID = '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const MASTER_SECTIONS =
  'cancel-reasons|contact-methods|event-categories|event-subcategories|floors|food-plans|media|options'

/** ログイン後の戻り先として許可するアプリ内パス（完全一致） */
const ALLOWED_PATH_PATTERNS: RegExp[] = [
  /^\/$/,
  /^\/cases$/,
  /^\/cases\/new$/,
  new RegExp(`^/cases/${UUID}$`),
  new RegExp(`^/cases/${UUID}/edit$`),
  new RegExp(`^/cases/${UUID}/print$`),
  /^\/analytics$/,
  /^\/import$/,
  /^\/master$/,
  new RegExp(`^/master/(?:${MASTER_SECTIONS})$`),
]

// eslint-disable-next-line no-control-regex
const FORBIDDEN_IN_PATH = /[\u0000-\u001f\u007f\s\\%]/
// eslint-disable-next-line no-control-regex
const FORBIDDEN_ANYWHERE = /[\u0000-\u001f\u007f\s\\#]/
const CASE_DETAIL_RE = new RegExp(`^/cases/(${UUID})$`)

/**
 * 戻り先として安全なアプリ内パス（許可されたクエリ付き）かを検証し、
 * 許可できる場合のみ「作り直した」パスを返す。不正なら null。
 */
export function sanitizeRedirectTo(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  if (raw.length === 0 || raw.length > MAX_REDIRECT_LENGTH) return null
  if (raw[0] !== '/' || raw.startsWith('//')) return null
  if (FORBIDDEN_ANYWHERE.test(raw)) return null

  const q = raw.indexOf('?')
  const path = q === -1 ? raw : raw.slice(0, q)
  if (FORBIDDEN_IN_PATH.test(path)) return null

  let url: URL
  try {
    url = new URL(raw, PLACEHOLDER_ORIGIN)
  } catch {
    return null
  }
  // 同一オリジン・パスの正規化後も元のパスと一致すること（../ や ./ による回避を拒否）
  if (url.origin !== PLACEHOLDER_ORIGIN) return null
  if (url.pathname !== path || url.hash !== '') return null

  if (!ALLOWED_PATH_PATTERNS.some((re) => re.test(path))) return null

  // クエリなし
  if (q === -1 || url.search === '') return path

  // 案件一覧・分析: 既存の検証（既知キーのみ残す・値の形式検証・作り直し）を再利用
  if (path === '/cases') return sanitizeReturnUrl('cases', raw)
  if (path === '/analytics') return sanitizeReturnUrl('analytics', raw)

  // 案件詳細: 「前の画面に戻る」用の from・nav だけを残す（不正な値は捨てる）
  if (CASE_DETAIL_RE.test(path)) {
    const from = url.searchParams.get('from')
    const nav = url.searchParams.get('nav')
    const out = new URLSearchParams()
    if ((from === 'cases' || from === 'analytics') && isUuid(nav)) {
      out.set('from', from)
      out.set('nav', nav)
    }
    const query = out.toString()
    return query ? `${path}?${query}` : path
  }

  // それ以外の画面: クエリは使わないので捨てる
  return path
}

/** 検証に通れば戻り先、通らなければ既定（ダッシュボード） */
export function safeRedirectTo(raw: unknown, fallback: string = DEFAULT_AFTER_LOGIN_PATH): string {
  return sanitizeRedirectTo(raw) ?? fallback
}

/**
 * ログイン画面へのパスを作る。元のパス（と許可されたクエリ）が許可できる場合だけ redirectTo を付ける。
 *  ・パス+クエリの検証に失敗しても、パスだけ許可できるならパスのみで戻す（案件詳細などを失わない）
 *  ・許可できない場合・ダッシュボードの場合は '/login'（ログイン後は既定ページ）
 */
export function buildLoginPath(pathname: unknown, search: unknown = ''): string {
  const path = typeof pathname === 'string' ? pathname : ''
  const query = typeof search === 'string' ? search : ''
  const target = sanitizeRedirectTo(path + query) ?? sanitizeRedirectTo(path)
  if (!target || target === DEFAULT_AFTER_LOGIN_PATH) return LOGIN_PATH
  return `${LOGIN_PATH}?redirectTo=${encodeURIComponent(target)}`
}

/**
 * 未ログイン時に middleware がログイン画面へ誘導してよいパスか（パス部分のみで判定）。
 * （許可リストにある画面だけ。それ以外のパスは従来どおりページ側の処理に任せる）
 */
export function isLoginRedirectablePath(pathname: unknown): boolean {
  return typeof pathname === 'string' && sanitizeRedirectTo(pathname) !== null
}
