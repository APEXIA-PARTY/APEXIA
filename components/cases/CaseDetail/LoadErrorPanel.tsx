'use client'

import { useRouter } from 'next/navigation'
import Link from 'next/link'

/**
 * 案件の取得に一時的に失敗したときの表示（404とは別）。
 * 自動再試行はしない（無限ループ・過剰なリクエストを避ける）。利用者が「再読み込み」を押したときだけ再取得する。
 * 原因の詳細（エラー内容・案件情報）は画面に出さない。
 */
export function CaseLoadErrorPanel() {
  const router = useRouter()
  return (
    <div className="flex min-h-[50vh] items-center justify-center px-4">
      <div className="w-full max-w-md text-center">
        <h1 className="text-xl font-bold text-foreground">案件を読み込めませんでした</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          通信状況またはサーバー側の一時的な問題の可能性があります。しばらくしてから、もう一度お試しください。
        </p>
        <div className="mt-6 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => router.refresh()}
            className="inline-flex items-center gap-2 rounded-md bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:opacity-90"
          >
            再読み込み
          </button>
          <Link
            href="/cases"
            className="inline-flex items-center gap-2 rounded-md border border-border px-5 py-2.5 text-sm text-muted-foreground hover:bg-muted"
          >
            案件一覧へ
          </Link>
        </div>
      </div>
    </div>
  )
}
