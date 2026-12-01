import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { buildLoginPath, isLoginRedirectablePath } from '@/lib/utils/loginRedirect'
import { isTransientAuthError } from '@/lib/utils/caseFetchError'

type CookieToSet = {
  name: string
  value: string
  options?: CookieOptions
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet: CookieToSet[]) {
          // セッション更新で発行された新しいCookieを、(1) このリクエスト（後続のページ処理が読む）と
          // (2) ブラウザへの応答 の両方へ反映する。応答は作り直す（@supabase/ssr の推奨形）。
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))
          response = NextResponse.next({ request })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  )

  const { data: { user }, error } = await supabase.auth.getUser()

  // 未ログイン（またはセッション切れ）で、許可リストにある画面を開いた場合だけ、
  // 元のパス（と、既存機能が使う許可されたクエリだけ）を redirectTo に付けてログイン画面へ誘導する。
  //  ・API（/api/**）は対象外（従来どおり各ルートが401/403を返す。Cron認証にも影響しない）
  //  ・通信・Supabase側の一時的な障害でログイン状態を判定できなかった場合は誘導しない（ページ側の処理に任せる）
  //  ・許可リスト外のパスは従来どおりページ側の処理に任せる
  const { pathname } = request.nextUrl
  if (!user && !isTransientAuthError(error) && isLoginRedirectablePath(pathname)) {
    const redirectResponse = NextResponse.redirect(new URL(buildLoginPath(pathname, request.nextUrl.search), request.url))
    // セッション更新で設定されたCookie（削除を含む）を、リダイレクト応答へも引き継ぐ
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie))
    return redirectResponse
  }

  return response
}

export const config = {
  matcher: [
    /*
     * 以下を除外
     * - _next/static
     * - _next/image
     * - favicon.ico
     * - 画像拡張子
     */
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
