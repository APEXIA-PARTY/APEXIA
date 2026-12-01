import { createClient } from '@/lib/supabase/server'
import { getCurrentUserAndRoleWithStatus } from '@/lib/auth/helpers'
import { notFound, redirect } from 'next/navigation'
import { PageHeader } from '@/components/layout/PageHeader'
import { CaseDetailBasicInfo } from '@/components/cases/CaseDetail/BasicInfo'
import { CaseDetailTimeline } from '@/components/cases/CaseDetail/Timeline'
import { CaseDetailProcedure } from '@/components/cases/CaseDetail/Procedure'
import { CaseDetailHistory } from '@/components/cases/CaseDetail/History'
import { CaseDeleteButton } from '@/components/cases/CaseDetail/DeleteButton'
import { CaseStatusChanger } from '@/components/cases/CaseDetail/StatusChanger'
import { CaseOptionsSection } from '@/components/cases/CaseDetail/Options'
import { CaseFoodPlansSection } from '@/components/cases/CaseDetail/FoodPlans'
import { CaseChecklistSection } from '@/components/cases/CaseDetail/Checklist'
import { CaseFilesSection } from '@/components/cases/CaseDetail/Files'
import { CaseHoldLogSection } from '@/components/cases/CaseDetail/HoldLog'
import { StatusBadge } from '@/components/cases/StatusBadge'
import { formatDate, formatCurrency } from '@/lib/utils/format'
import { CaseStatus } from '@/types/database'
import { GCalButton } from '@/components/cases/CaseDetail/GCalButton'
import { DuplicateCaseButton } from '@/components/cases/DuplicateCaseButton'
import Link from 'next/link'
import { Pencil, Lock, AlertTriangle } from 'lucide-react'
import { PdfDownloadButton } from '@/components/cases/PdfDownloadButton'
import { BackToPreviousButton } from '@/components/cases/CaseDetail/BackToPreviousButton'
import { CaseLoadErrorPanel } from '@/components/cases/CaseDetail/LoadErrorPanel'
import { buildLoginPath } from '@/lib/utils/loginRedirect'
import { classifyCaseFetchError, isValidCaseId } from '@/lib/utils/caseFetchError'

export default async function CaseDetailPage({
  params,
  searchParams,
}: {
  params: { id: string }
  searchParams: { from?: string | string[]; nav?: string | string[] }
}) {
  // 案件IDがUUID形式でなければ、DBへ問い合わせず404（不正な形式のURL）
  if (!isValidCaseId(params.id)) notFound()
  // 「前の画面に戻る」用の from・nav だけをログイン後も保持する（検証は buildLoginPath 内で実施）
  const navQuery =
    typeof searchParams.from === 'string' && typeof searchParams.nav === 'string'
      ? `?from=${encodeURIComponent(searchParams.from)}&nav=${encodeURIComponent(searchParams.nav)}`
      : ''
  const loginPath = buildLoginPath(`/cases/${params.id}`, navQuery)

  // getUser() を1回だけ呼んで user と role を同時取得
  const { user, role, status: authStatus } = await getCurrentUserAndRoleWithStatus()
  // 未ログイン・セッション切れ → ログイン画面へ（ログイン後はこの案件詳細へ戻る）
  if (!user && authStatus === 'unauthenticated') redirect(loginPath)
  // 通信・認証サーバーの一時的な障害でログイン状態を判定できなかった場合は、404にもログイン画面にもせず再試行を案内
  if (!user) return <CaseLoadErrorPanel />

  const supabase = await createClient()
  // 権限取得: admin/staff は編集可、viewer は閲覧のみ
  const isEditable = role === 'admin' || role === 'staff'
  const appBaseUrl  = process.env.NEXT_PUBLIC_APP_URL ?? ''

  // maybeSingle: 該当行なし（存在しない・RLSで閲覧不可）はエラーにせず data=null で返る。
  // error が返るのは、通信・サーバー側の問題など「行の有無が判定できなかった」場合
  const { data: c, error, status: fetchStatus } = await supabase
    .from('cases')
    .select(`
      *,
      media_master(id, name),
      contact_method_master(id, name),
      floor_master(id, name),
      event_category_master(id, name),
      event_subcategory_master(id, name),
      cancel_reason_master(id, name, is_auto_cancel),
      case_history(*)
    `)
    .eq('id', params.id)
    .maybeSingle()

  if (error) {
    const outcome = classifyCaseFetchError({ status: fetchStatus, code: error.code, message: error.message })
    if (outcome === 'unauthenticated') redirect(loginPath)
    // 存在しない・権限なし（RLS）・ID形式不正は、存在を漏らさないため区別せず404
    if (outcome === 'not_found') notFound()
    // 通信エラー・Supabase側の一時的なエラー・予期しないエラーは404にせず、再試行できる表示にする
    console.error('[case detail] fetch failed', { outcome, status: fetchStatus, code: error.code })
    return <CaseLoadErrorPanel />
  }
  if (!c) notFound()

  return (
    <div className="space-y-4 max-w-4xl">
      {/* ヘッダー */}
      <PageHeader
        title={c.company ?? '（会社名未設定）'}
        description={`${c.event_name ?? '—'} · 開催: ${formatDate(c.event_date)}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/cases" className="text-sm text-muted-foreground hover:underline">
              ← 一覧
            </Link>
            {/* 案件一覧・日別問合せから通常クリック/Enterで開いた場合だけ表示（条件を満たさなければ何も出ない） */}
            <BackToPreviousButton
              caseId={params.id}
              from={typeof searchParams.from === 'string' ? searchParams.from : undefined}
              nav={typeof searchParams.nav === 'string' ? searchParams.nav : undefined}
            />
            {/* PDF出力（全ロール）: fetch+blob で credentials:include を確実に送信 */}
            <PdfDownloadButton caseId={params.id} />

            {isEditable ? (
              <>
                {/* Googleカレンダー */}
                <GCalButton
                  caseId={params.id}
                  company={c.company}
                  eventName={c.event_name}
                  contact={c.contact}
                  eventDate={c.event_date}
                  startTime={c.start_time}
                  endTime={c.end_time}
                  notes={c.notes}
                  gcalEventId={c.gcal_event_id}
                  appBaseUrl={appBaseUrl}
                  isEditable={isEditable}
                  status={c.status}
                  floor={(c.floor_master as any)?.name ?? null}
                  loadInTime={c.load_in_time ?? (c as any).setup_time}
                  fullExitTime={c.full_exit_time}
                  contactMethod={(c.contact_method_master as any)?.name ?? null}
                  media={(c.media_master as any)?.name ?? null}
                />
                <Link
                  href={`/cases/${params.id}/edit`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-input bg-background px-3 py-1.5 text-sm hover:bg-muted"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  編集
                </Link>
                <DuplicateCaseButton caseId={params.id} eventName={c.event_name} company={c.company} variant="button" />
                <CaseDeleteButton caseId={params.id} company={c.company} />
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-md border border-border bg-muted/50 px-2.5 py-1 text-xs text-muted-foreground">
                <Lock className="h-3 w-3" />閲覧のみ
              </span>
            )}
          </div>
        }
      />

      {/* ステータス変更 + 金額バー */}
      <div className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-border bg-card px-5 py-4">
        {isEditable ? (
          <CaseStatusChanger
            caseId={params.id}
            currentStatus={c.status as CaseStatus}
            autoCancel={c.auto_cancel}
            currentCancelReasonId={c.cancel_reason_id}
            currentCancelNote={c.cancel_note}
          />
        ) : (
          <div className="flex items-center gap-2">
            {/* viewer は変更ボタンなし、表示のみ */}
            <StatusBadge status={c.status as CaseStatus} autoCancel={c.auto_cancel} />
          </div>
        )}
        {c.estimate_amount > 0 && (
          <span className="text-lg font-bold text-green-700">
            {formatCurrency(c.estimate_amount)}
          </span>
        )}
      </div>

      {/* キャンセル情報バナー */}
      {c.status === 'cancelled' && (
        <div className={`rounded-lg border px-5 py-3 ${c.auto_cancel ? 'border-orange-300 bg-orange-50' : 'border-destructive/30 bg-destructive/5'}`}>
          <div className="flex items-start gap-2">
            {c.auto_cancel && <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600" />}
            <div>
              <p className={`text-sm font-medium ${c.auto_cancel ? 'text-orange-800' : 'text-destructive'}`}>
                {c.auto_cancel ? '【自動キャンセル】' : 'キャンセル'}
                {' '}理由: {(c.cancel_reason_master as any)?.name ?? '—'}
              </p>
              {c.cancel_note && (
                <p className="mt-1 text-sm text-muted-foreground">{c.cancel_note}</p>
              )}
              {c.auto_cancel && (
                <p className="mt-1 text-xs text-orange-600">
                  開催予定日（{formatDate(c.event_date)}）を過ぎたため自動的にキャンセルされました
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* viewer 向け閲覧専用バナー */}
      {!isEditable && (
        <div className="rounded-md border border-orange-200 bg-orange-50 px-4 py-2 text-xs text-orange-700">
          閲覧専用モードです。編集・追加・削除はできません。
        </div>
      )}

      {/* ① 基本情報 */}
      <CaseDetailBasicInfo caseData={c as any} />

      {/* ② タイムスケジュール */}
      <CaseDetailTimeline caseData={c as any} />

      {/* ③ 確認手続き */}
      <CaseDetailProcedure caseData={c as any} caseId={params.id} isEditable={isEditable} />

      {/* ④ 飲食プラン */}
      <CaseFoodPlansSection
        caseId={params.id}
        isEditable={isEditable}
      />

      {/* ⑤ 備品・設備 / ⑥ 機材・オペレーター */}
      <CaseOptionsSection caseId={params.id} isEditable={isEditable} />

      {/* ⑥ 確認事項 */}
      <CaseChecklistSection caseId={params.id} isEditable={isEditable} />

      {/* ⑦ 添付ファイル / ⑧ レイアウト図 */}
      <CaseFilesSection caseId={params.id} isEditable={isEditable} />

      {/* 仮押さえ管理 */}
      <CaseHoldLogSection caseId={params.id} currentStatus={c.status} isEditable={isEditable} />

      {/* 案件履歴 */}
      <CaseDetailHistory history={(c.case_history as any) ?? []} />
    </div>
  )
}
