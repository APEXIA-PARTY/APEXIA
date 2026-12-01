import { createClient } from '@/lib/supabase/server'
import { UserRole } from '@/types/database'
import { isTransientAuthError } from '@/lib/utils/caseFetchError'

/**
 * 現在のログインユーザーを取得する
 * サーバーコンポーネント・Route Handler から呼び出す
 */
export async function getCurrentUser() {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return null
  return user
}

/**
 * ユーザーのロールを取得する
 * Supabase の user_metadata に role を格納している前提
 * 初期ユーザーは Supabase Dashboard から手動で role を設定する
 */
export async function getCurrentUserRole(): Promise<UserRole | null> {
  const user = await getCurrentUser()
  if (!user) return null

  // user_metadata.role を参照
  const role = user.user_metadata?.role as UserRole | undefined
  return role ?? 'viewer' // デフォルトは viewer
}

/**
 * 管理者のみ許可するガード
 * Route Handler 内で使用する
 */
export async function requireAdmin(): Promise<{ error: Response | null }> {
  const role = await getCurrentUserRole()
  if (role !== 'admin') {
    return {
      error: new Response(
        JSON.stringify({ message: '管理者権限が必要です' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    }
  }
  return { error: null }
}

/**
 * staff 以上の権限を要求するガード（admin + staff）
 */
export async function requireStaff(): Promise<{ error: Response | null }> {
  const role = await getCurrentUserRole()
  if (!role || role === 'viewer') {
    return {
      error: new Response(
        JSON.stringify({ message: 'スタッフ以上の権限が必要です' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      ),
    }
  }
  return { error: null }
}

/**
 * ユーザーとロールを1回の getUser() で同時取得する
 * 詳細画面・ダッシュボードなど、user と role の両方が必要なページ用
 * 既存の getCurrentUser() / getCurrentUserRole() は変更しない
 */
export async function getCurrentUserAndRole(): Promise<{
  user: Awaited<ReturnType<typeof getCurrentUser>>
  role: UserRole | null
}> {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { user: null, role: null }
  const role = (user.user_metadata?.role as UserRole | undefined) ?? 'viewer'
  return { user, role }
}

/**
 * getCurrentUserAndRole() に「判定できなかった理由」を加えた版（案件詳細ページ用）。
 *  status: 'ok'              … ログイン済み
 *          'unauthenticated' … 未ログイン・セッション切れ（再認証が必要）
 *          'transient'       … 通信・Supabase側の一時的な障害でログイン状態を判定できなかった
 * 既存の getCurrentUserAndRole() / getCurrentUser() は変更しない。
 */
export async function getCurrentUserAndRoleWithStatus(): Promise<{
  user: Awaited<ReturnType<typeof getCurrentUser>>
  role: UserRole | null
  status: 'ok' | 'unauthenticated' | 'transient'
}> {
  const supabase = await createClient()
  let result
  try {
    result = await supabase.auth.getUser()
  } catch {
    return { user: null, role: null, status: 'transient' }
  }
  const { data: { user }, error } = result
  if (error || !user) {
    return {
      user: null,
      role: null,
      status: isTransientAuthError(error) ? 'transient' : 'unauthenticated',
    }
  }
  const role = (user.user_metadata?.role as UserRole | undefined) ?? 'viewer'
  return { user, role, status: 'ok' }
}

/**
 * 認証済みかどうかのガード
 */
export async function requireAuth(): Promise<{ error: Response | null }> {
  const user = await getCurrentUser()
  if (!user) {
    return {
      error: new Response(
        JSON.stringify({ message: 'ログインが必要です' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      ),
    }
  }
  return { error: null }
}
