/**
 * Googleカレンダーの説明欄に書く「案件詳細URL」の生成（DB・ネットワーク・ブラウザAPI非依存の純粋関数）。
 *
 * URLの末尾に無害なクエリ `?src=gcal` を付ける。
 * 目的: 説明欄のリンクの最後の1文字（または数文字）が、リンク範囲から外れる事象が報告されている。
 *       案件IDをURLの末尾に置かないことで、末尾が欠落しても欠けるのはクエリの末尾だけになり、
 *       案件ID（UUID 36文字）は壊れない。
 * ・案件IDの形式・検証は変更しない（呼び出し側が渡した案件IDをそのまま使う）
 * ・クエリ `src` は何にも使わない（認証・権限・表示は変えない。ページ側は未知のクエリを無視する）
 * ・既存の `/cases/<案件ID>` だけのURLも、引き続きそのまま使える
 *
 * node --test から読み込めるよう、他ファイルへのimportは持たない自己完結のファイル。
 */

/** 末尾に付けるクエリ（先頭の ? を含まない） */
export const CASE_LINK_SOURCE_QUERY = 'src=gcal'

/**
 * `<ベースURL>/cases/<案件ID>?src=gcal` を返す。
 * ベースURLの前後の空白と末尾の `/` は取り除く（二重スラッシュを防ぐ）。ベースURLが空なら相対パス。
 */
export function buildCaseDetailUrl(appBaseUrl: string | null | undefined, caseId: string): string {
  const base = (appBaseUrl ?? '').trim().replace(/\/+$/, '')
  return `${base}/cases/${caseId}?${CASE_LINK_SOURCE_QUERY}`
}
