/**
 * Googleカレンダー説明欄の案件詳細URL生成（lib/utils/caseDetailUrl.ts）の自動テスト。node:test、追加の依存関係なし。
 * 実行: node --test lib/utils/caseDetailUrl.test.ts
 * ブラウザ・ネットワーク・DB・顧客データには一切触れない（IDはすべて架空のUUID）。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { buildCaseDetailUrl, CASE_LINK_SOURCE_QUERY } from './caseDetailUrl.ts'

const IDS = ['52045de1-1a77-4bfe-9544-b11bf593f148', '784c90f9-4f7d-40cc-9edb-8bf47651d8a5']
const BASE = 'https://example-app.vercel.app'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

describe('buildCaseDetailUrl', () => {
  for (const id of IDS) {
    test(`形式: <base>/cases/<ID>?src=gcal（ID …${id.slice(-4)}）`, () => {
      assert.equal(buildCaseDetailUrl(BASE, id), `${BASE}/cases/${id}?src=gcal`)
      assert.equal(CASE_LINK_SOURCE_QUERY, 'src=gcal')
    })
    test(`案件IDの36文字が維持される（ID …${id.slice(-4)}）`, () => {
      const url = buildCaseDetailUrl(BASE, id)
      const m = /\/cases\/([^?]+)\?/.exec(url)
      assert.ok(m)
      assert.equal(m[1], id)
      assert.equal(m[1].length, 36)
      assert.match(m[1], UUID_RE)
    })
    test(`末尾が1〜8文字欠けても、案件IDは壊れない（ID …${id.slice(-4)}）`, () => {
      const url = buildCaseDetailUrl(BASE, id)
      const queryStart = url.indexOf('?')
      for (let cut = 1; cut <= 8; cut++) {
        const truncated = url.slice(0, url.length - cut)
        assert.ok(truncated.length > queryStart, '? 以降だけが欠ける範囲')
        const idPart = /\/cases\/([^?]+)/.exec(truncated)?.[1]
        assert.equal(idPart, id, `末尾${cut}文字欠落でも案件IDが一致`)
      }
    })
    test(`URLエンコード前後で内容が一致する（ID …${id.slice(-4)}）`, () => {
      const url = buildCaseDetailUrl(BASE, id)
      const description = ['会社名: ダミー', '', '▼ 案件詳細（APEXIA）', url].join('\n')
      const encoded = `https://calendar.google.com/calendar/render?action=TEMPLATE&details=${encodeURIComponent(description)}`
      const decoded = new URL(encoded).searchParams.get('details')
      assert.equal(decoded, description)
      assert.equal(decoded!.split('\n').at(-1), url)
    })
  }

  test('不可視文字・空白・改行が混入しない', () => {
    const url = buildCaseDetailUrl(BASE, IDS[0])
    const invisible = new RegExp('[\\s' + [0x200b, 0x200c, 0x200d, 0x200e, 0x200f, 0x2028, 0x2029, 0xa0, 0xfeff].map((c) => String.fromCharCode(c)).join('') + ']')
    assert.equal(invisible.test(url), false)
    assert.equal(url, url.trim())
  })

  test('二重スラッシュを作らない（ベースURL末尾の / を除去）', () => {
    assert.equal(buildCaseDetailUrl(`${BASE}/`, IDS[0]), `${BASE}/cases/${IDS[0]}?src=gcal`)
    assert.equal(buildCaseDetailUrl(`${BASE}///`, IDS[0]), `${BASE}/cases/${IDS[0]}?src=gcal`)
    const afterScheme = buildCaseDetailUrl(`${BASE}/`, IDS[0]).replace(/^https:\/\//, '')
    assert.equal(afterScheme.includes('//'), false)
  })

  test('ベースURLの前後の空白は除去する', () => {
    assert.equal(buildCaseDetailUrl(`  ${BASE}  `, IDS[0]), `${BASE}/cases/${IDS[0]}?src=gcal`)
  })

  test('ベースURLが空・未設定なら相対パス（従来と同じ挙動）', () => {
    assert.equal(buildCaseDetailUrl('', IDS[0]), `/cases/${IDS[0]}?src=gcal`)
    assert.equal(buildCaseDetailUrl(undefined, IDS[0]), `/cases/${IDS[0]}?src=gcal`)
    assert.equal(buildCaseDetailUrl(null, IDS[0]), `/cases/${IDS[0]}?src=gcal`)
  })

  test('案件IDは加工しない（呼び出し側の値をそのまま使う。補完・検証の緩和はしない）', () => {
    const shortId = IDS[0].slice(0, -1)
    assert.equal(buildCaseDetailUrl(BASE, shortId), `${BASE}/cases/${shortId}?src=gcal`)
  })
})
