/**
 * 案件詳細の取得結果の分類（lib/utils/caseFetchError.ts）の自動テスト。node:test、追加の依存関係なし。
 * 実行: node --test lib/utils/caseFetchError.test.ts
 * ブラウザ・ネットワーク・DB・顧客データには一切触れない。
 */
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import { classifyCaseFetchError, isValidCaseId, isTransientAuthError } from './caseFetchError.ts'

describe('isValidCaseId', () => {
  test('UUID形式は true（大文字小文字どちらも）', () => {
    assert.equal(isValidCaseId('123e4567-e89b-42d3-a456-426614174000'), true)
    assert.equal(isValidCaseId('123E4567-E89B-42D3-A456-426614174000'), true)
  })
  test('不正な形式は false', () => {
    for (const v of ['', 'abc', '123', 'null', 'undefined', '123e4567-e89b-42d3-a456-42661417400', "1' or '1'='1", undefined, null, 5, ['x']]) {
      assert.equal(isValidCaseId(v), false, String(v))
    }
  })
})

describe('classifyCaseFetchError', () => {
  test('JWT期限切れ・401 → unauthenticated', () => {
    assert.equal(classifyCaseFetchError({ status: 401 }), 'unauthenticated')
    assert.equal(classifyCaseFetchError({ code: 'PGRST301' }), 'unauthenticated')
    assert.equal(classifyCaseFetchError({ message: 'JWT expired' }), 'unauthenticated')
  })
  test('権限なし・存在しない・ID形式不正 → not_found（存在を漏らさない）', () => {
    assert.equal(classifyCaseFetchError({ status: 403 }), 'not_found')
    assert.equal(classifyCaseFetchError({ status: 406, code: 'PGRST116' }), 'not_found')
    assert.equal(classifyCaseFetchError({ code: '42501' }), 'not_found')
    assert.equal(classifyCaseFetchError({ code: '22P02' }), 'not_found')
  })
  test('通信エラー・5xx・タイムアウト・レート制限 → transient（404にしない）', () => {
    assert.equal(classifyCaseFetchError({ status: 0, message: 'TypeError: fetch failed' }), 'transient')
    assert.equal(classifyCaseFetchError({ status: 500 }), 'transient')
    assert.equal(classifyCaseFetchError({ status: 502 }), 'transient')
    assert.equal(classifyCaseFetchError({ status: 503 }), 'transient')
    assert.equal(classifyCaseFetchError({ status: 504 }), 'transient')
    assert.equal(classifyCaseFetchError({ status: 408 }), 'transient')
    assert.equal(classifyCaseFetchError({ status: 429 }), 'transient')
    assert.equal(classifyCaseFetchError({ code: '57014' }), 'transient')
    assert.equal(classifyCaseFetchError({ code: '08006' }), 'transient')
    assert.equal(classifyCaseFetchError({ code: 'PGRST002' }), 'transient')
    assert.equal(classifyCaseFetchError({ message: 'Network request failed' }), 'transient')
    assert.equal(classifyCaseFetchError({ message: 'ECONNRESET' }), 'transient')
  })
  test('予期しないエラー → unknown（404にしない）', () => {
    assert.equal(classifyCaseFetchError({ status: 400, code: 'XX000', message: 'something' }), 'unknown')
    assert.equal(classifyCaseFetchError(null), 'unknown')
    assert.equal(classifyCaseFetchError(undefined), 'unknown')
    assert.equal(classifyCaseFetchError({}), 'unknown')
  })
  test('優先順位: 401 は transient 文言を含んでも unauthenticated', () => {
    assert.equal(classifyCaseFetchError({ status: 401, message: 'timeout' }), 'unauthenticated')
  })
})

describe('isTransientAuthError', () => {
  test('セッションなしは一時障害ではない（=再認証が必要）', () => {
    assert.equal(isTransientAuthError({ name: 'AuthSessionMissingError', status: 400 }), false)
    assert.equal(isTransientAuthError({ name: 'AuthApiError', status: 401, message: 'invalid JWT' }), false)
    assert.equal(isTransientAuthError({ name: 'AuthApiError', status: 400, message: 'Invalid Refresh Token: Already Used' }), false)
  })
  test('通信・サーバー障害は一時障害', () => {
    assert.equal(isTransientAuthError({ name: 'AuthRetryableFetchError', status: 0 }), true)
    assert.equal(isTransientAuthError({ name: 'AuthApiError', status: 503 }), true)
    assert.equal(isTransientAuthError({ status: 500 }), true)
    assert.equal(isTransientAuthError({ message: 'fetch failed' }), true)
    assert.equal(isTransientAuthError({ status: 429 }), true)
  })
  test('エラーなし・不明は false', () => {
    assert.equal(isTransientAuthError(null), false)
    assert.equal(isTransientAuthError(undefined), false)
    assert.equal(isTransientAuthError({}), false)
  })
})
