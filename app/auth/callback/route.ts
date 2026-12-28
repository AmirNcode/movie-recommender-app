import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

function getSafeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//')) {
    return '/'
  }
  return next
}

function getErrorUrl(origin: string, next: string, error: string): URL {
  // A failed reset link should lead to requesting a new one, not to a login
  // form asking for the password the user has forgotten.
  if (next === '/reset-password') {
    return new URL('/forgot-password?error=link_failed', origin)
  }
  const url = new URL('/login', origin)
  url.searchParams.set('error', error)
  if (next !== '/') url.searchParams.set('next', next)
  return url
}

export async function GET(request: Request) {
  const requestUrl = new URL(request.url)
  const code = requestUrl.searchParams.get('code')
  const next = getSafeNext(requestUrl.searchParams.get('next'))

  if (!code) {
    return NextResponse.redirect(getErrorUrl(requestUrl.origin, next, 'missing_code'))
  }

  const supabase = await createClient()
  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    return NextResponse.redirect(getErrorUrl(requestUrl.origin, next, 'oauth_callback_failed'))
  }

  if (next === '/' || next === '/onboarding') {
    const {
      data: { user },
    } = await supabase.auth.getUser()

    if (user) {
      const { count } = await supabase
        .from('swipe_states')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .limit(1)

      if (!count) {
        return NextResponse.redirect(new URL('/onboarding', requestUrl.origin))
      }
    }

    if (next === '/onboarding') {
      return NextResponse.redirect(new URL('/', requestUrl.origin))
    }
  }

  return NextResponse.redirect(new URL(next, requestUrl.origin))
}
