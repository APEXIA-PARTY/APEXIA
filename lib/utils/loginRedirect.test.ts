/**
 * ログイン後の戻り先検証（lib/utils/loginRedirect.ts）の自動テスト。node:test、追加の依存関係なし。
 * 実行: node --test lib/utils/loginRedirect.test.ts
 * ブラウザ・ネットワーク・DB・顧客データには一切触れない（IDはすべて架空のUUID）。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import {
  sanitizeRedirectTo,
  safeRedirectTo,
  buildLoginPath,
  isLoginRedirectablePath,
} from './loginRedirect.ts'

const ID = '123e4567-e89b-42d3-a456-426614174000'

describe('sanitizeRedirectTo: 許可する戻り先', () => {
  const ok = [
    '/',
    '/cases',
    '/cases/new',
    `/cases/${ID}`,
    `/cases/${ID.toUpperCase()}`,
    `/cases/${ID}/edit`,
    `/cases/${ID}/print`,
    '/analytics',
    '/import',
    '/master',
    '/master/media',
    '/master/food-plans',
  ]
  for (const p of ok) {
    test(`許可: ${p}`, () => assert.equal(sanitizeRedirectTo(p), p))
  }
})

describe('sanitizeRedirectTo: 拒否する値（オープンリダイレクト・回避）', () => {
  const bad: [string, unknown][] = [
    ['外部URL', 'https://evil.example/'],
    ['プロトコル相対 //', '//evil.example/cases'],
    ['プロトコル相対 //(スラッシュ+パス)', `//evil.example/cases/${ID}`],
    ['バックスラッシュ', '/\\evil.example'],
    ['バックスラッシュ2', `/cases/${ID}\\..\\`],
    ['先頭バックスラッシュ', '\\\\evil.example'],
    ['javascript:', 'javascript:alert(1)'],
    ['data:', 'data:text/html,x'],
    ['空文字', ''],
    ['null', null],
    ['undefined', undefined],
    ['数値', 123],
    ['配列', ['/cases']],
    ['相対パス（/なし）', 'cases'],
    ['改行', `/cases/${ID}\n`],
    ['タブ', `/cases/${ID}\t`],
    ['NUL', `/cases/${ID}\u0000`],
    ['空白', `/cases/${ID} `],
    ['エンコード済みスラッシュ', '/%2f%2fevil.example'],
    ['エンコード済み//', '%2f%2fevil.example'],
    ['二重エンコード', '/%252f%252fevil.example'],
    ['エンコードされたバックスラッシュ', '/%5cevil.example'],
    ['%を含む正規パス', `/cases/%31${ID.slice(1)}`],
    ['フラグメント付き', `/cases/${ID}#x`],
    ['クエリ内のフラグメント', '/cases?search=a#x'],
    ['クエリ値に外部URL(known key不正値: status)', '/cases?status=https://evil.example'],
    ['クエリ値 page 不正', '/cases?page=-1'],
    ['クエリ値 sortBy 不正', '/cases?sortBy=password'],
    ['クエリ値 media_id 不正', '/cases?media_id=//evil'],
    ['クエリ値 制御文字(%0A)', '/cases?search=a%0Ab'],
    ['analytics: month 不正', '/analytics?view=inquiry&tab=daily&month=2026-13'],
    ['analytics: day が月と不一致', '/analytics?view=inquiry&tab=daily&month=2026-10&day=2026-11-01'],
    ['パスにエンコード(%)+クエリ', '/cases%2f..?search=a'],
    ['クエリ付きでもパス不許可', '/api/cases?search=a'],
    ['クエリ付きでもパス不許可2', '/login?redirectTo=/cases'],
    ['パストラバーサル', `/cases/../analytics`],
    ['ドット区間', `/cases/./new`],
    ['末尾スラッシュ', '/cases/'],
    ['案件ID形式不正', '/cases/not-a-uuid'],
    ['UUID短い', '/cases/123e4567-e89b-42d3-a456-42661417400'],
    ['許可リスト外の画面', '/admin'],
    ['許可リスト外: API', '/api/cases'],
    ['許可リスト外: ログイン自身', '/login'],
    ['許可リスト外: マスタ不明', '/master/unknown'],
    ['許可リスト外: 深いパス', `/cases/${ID}/edit/extra`],
    ['長すぎる', `/cases/${'a'.repeat(300)}`],
  ]
  for (const [name, value] of bad) {
    test(`拒否: ${name}`, () => assert.equal(sanitizeRedirectTo(value), null))
  }
})

describe('safeRedirectTo / buildLoginPath / isLoginRedirectablePath', () => {
  test('不正な値は既定（ダッシュボード）へ', () => {
    assert.equal(safeRedirectTo('//evil.example'), '/')
    assert.equal(safeRedirectTo(null), '/')
    assert.equal(safeRedirectTo('https://evil.example'), '/')
  })
  test('正当な値はそのまま', () => {
    assert.equal(safeRedirectTo(`/cases/${ID}`), `/cases/${ID}`)
  })
  test('fallback を指定できる', () => {
    assert.equal(safeRedirectTo('bad', '/cases'), '/cases')
  })
  test('buildLoginPath: 案件詳細は redirectTo 付き（エンコード済み）', () => {
    assert.equal(buildLoginPath(`/cases/${ID}`), `/login?redirectTo=${encodeURIComponent(`/cases/${ID}`)}`)
  })
  test('buildLoginPath: ダッシュボード・不正な値は /login のみ', () => {
    assert.equal(buildLoginPath('/'), '/login')
    assert.equal(buildLoginPath('//evil.example'), '/login')
    assert.equal(buildLoginPath('/login'), '/login')
    assert.equal(buildLoginPath(undefined), '/login')
  })
  test('buildLoginPath の結果を searchParams 経由で往復しても同じパスに戻る', () => {
    const login = buildLoginPath(`/cases/${ID}/print`)
    const roundTrip = new URL(login, 'http://apexia.invalid').searchParams.get('redirectTo')
    assert.equal(safeRedirectTo(roundTrip), `/cases/${ID}/print`)
  })
  test('isLoginRedirectablePath: 画面は true、API・静的・ログインは false', () => {
    assert.equal(isLoginRedirectablePath(`/cases/${ID}`), true)
    assert.equal(isLoginRedirectablePath('/cases'), true)
    assert.equal(isLoginRedirectablePath('/api/auto-cancel'), false)
    assert.equal(isLoginRedirectablePath('/api/cases'), false)
    assert.equal(isLoginRedirectablePath('/login'), false)
    assert.equal(isLoginRedirectablePath('/_next/static/x.js'), false)
    assert.equal(isLoginRedirectablePath('/favicon.ico'), false)
  })
  test('無限リダイレクトにならない: /login は誘導対象でも戻り先でもない', () => {
    assert.equal(isLoginRedirectablePath('/login'), false)
    assert.equal(sanitizeRedirectTo('/login'), null)
    assert.equal(safeRedirectTo('/login'), '/')
  })
})


describe('sanitizeRedirectTo: 許可クエリの保持（作り直し）', () => {
  test('案件一覧: 検索条件・絞り込み・ページを保持する（日本語の検索語を含む）', () => {
    const raw = `/cases?search=${encodeURIComponent('株式会社テスト')}&status=confirmed&year=2026&month=3&page=2&sortBy=event_date&sortOrder=asc`
    const out = sanitizeRedirectTo(raw)
    assert.ok(out)
    const u = new URL(out, 'http://apexia.invalid')
    assert.equal(u.pathname, '/cases')
    assert.equal(u.searchParams.get('search'), '株式会社テスト')
    assert.equal(u.searchParams.get('status'), 'confirmed')
    assert.equal(u.searchParams.get('year'), '2026')
    assert.equal(u.searchParams.get('month'), '3')
    assert.equal(u.searchParams.get('page'), '2')
    assert.equal(u.searchParams.get('sortBy'), 'event_date')
    assert.equal(u.searchParams.get('sortOrder'), 'asc')
  })
  test('案件一覧: media_id・floor_id（UUID）を保持する', () => {
    const raw = `/cases?media_id=${ID}&floor_id=${ID}`
    const out = sanitizeRedirectTo(raw)
    assert.ok(out)
    const u = new URL(out, 'http://apexia.invalid')
    assert.equal(u.searchParams.get('media_id'), ID)
    assert.equal(u.searchParams.get('floor_id'), ID)
  })
  test('案件一覧: 未知のキーは捨てる（検証済みのキーだけで作り直す）', () => {
    const out = sanitizeRedirectTo('/cases?page=2&redirect=//evil.example&foo=bar')
    assert.equal(out, '/cases?page=2')
  })
  test('分析（日別問合せ）: 条件を保持する', () => {
    const raw = `/analytics?view=inquiry&tab=daily&kind=media&target=${ID}&month=2026-10&day=2026-10-05&page=2`
    const out = sanitizeRedirectTo(raw)
    assert.ok(out)
    const u = new URL(out, 'http://apexia.invalid')
    assert.equal(u.pathname, '/analytics')
    assert.equal(u.searchParams.get('kind'), 'media')
    assert.equal(u.searchParams.get('day'), '2026-10-05')
    assert.equal(u.searchParams.get('page'), '2')
  })
  test('案件詳細: from・nav（戻る機能用）だけ保持し、他は捨てる', () => {
    const out = sanitizeRedirectTo(`/cases/${ID}?from=cases&nav=${ID}&x=1`)
    assert.equal(out, `/cases/${ID}?from=cases&nav=${ID}`)
  })
  test('案件詳細: from・nav が不正なら捨ててパスのみ', () => {
    assert.equal(sanitizeRedirectTo(`/cases/${ID}?from=evil&nav=${ID}`), `/cases/${ID}`)
    assert.equal(sanitizeRedirectTo(`/cases/${ID}?from=cases&nav=notuuid`), `/cases/${ID}`)
    assert.equal(sanitizeRedirectTo(`/cases/${ID}?from=cases`), `/cases/${ID}`)
  })
  test('クエリを使わない画面: クエリは捨ててパスのみ', () => {
    assert.equal(sanitizeRedirectTo('/cases/new?x=1'), '/cases/new')
    assert.equal(sanitizeRedirectTo(`/cases/${ID}/print?export=1`), `/cases/${ID}/print`)
    assert.equal(sanitizeRedirectTo('/master/media?a=b'), '/master/media')
  })
  test('空のクエリ（末尾?）はパスのみ', () => {
    assert.equal(sanitizeRedirectTo('/cases?'), '/cases')
  })
  test('buildLoginPath: クエリ付きを encode して往復できる', () => {
    const login = buildLoginPath('/cases', '?search=%E3%83%86%E3%82%B9%E3%83%88&page=2')
    const back = new URL(login, 'http://apexia.invalid').searchParams.get('redirectTo')
    const out = safeRedirectTo(back)
    const u = new URL(out, 'http://apexia.invalid')
    assert.equal(u.pathname, '/cases')
    assert.equal(u.searchParams.get('search'), 'テスト')
    assert.equal(u.searchParams.get('page'), '2')
  })
  test('buildLoginPath: クエリが不正でもパスが許可できればパスのみで戻す', () => {
    const login = buildLoginPath(`/cases/${ID}`, '?from=%0A')
    assert.equal(login, `/login?redirectTo=${encodeURIComponent(`/cases/${ID}`)}`)
    const login2 = buildLoginPath('/cases', '?page=-1')
    assert.equal(login2, `/login?redirectTo=${encodeURIComponent('/cases')}`)
  })
  test('buildLoginPath: 許可リスト外のパスは /login のみ（クエリがあっても）', () => {
    assert.equal(buildLoginPath('/api/cases', '?x=1'), '/login')
  })
  test('出力は入力の文字列そのままではなく、検証済みの値から作り直したもの', () => {
    const out = sanitizeRedirectTo('/cases?page=2&page=3&search=a')
    assert.ok(out)
    assert.equal(new URL(out, 'http://apexia.invalid').searchParams.getAll('page').length, 1)
  })
})
