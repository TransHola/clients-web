import { NextRequest, NextResponse } from 'next/server'
import { createAdminClient } from '@/lib/supabase/server'
import { resolveClientAuthOtpPolicy } from '@/lib/security/loginOtpGuard'

export async function GET(request: NextRequest) {
  const admin = createAdminClient()
  const searchParams = request.nextUrl.searchParams

  let country =
    searchParams.get('country') ||
    request.headers.get('cf-ipcountry') ||
    request.headers.get('x-vercel-ip-country') ||
    'GLOBAL'

  const email = String(searchParams.get('email') || '')
    .trim()
    .toLowerCase()
  if (email && email.includes('@')) {
    try {
      const { data: row } = await Promise.race([
        admin
          .from('profiles')
          .select('country')
          .ilike('email', email)
          .limit(1)
          .maybeSingle(),
        new Promise<{ data: null }>((r) => setTimeout(() => r({ data: null }), 800)),
      ])
      if ((row as any)?.country) {
        country = String((row as any).country)
      }
    } catch {}
  }

  const policy = await resolveClientAuthOtpPolicy(admin, country)
  return NextResponse.json(
    { ok: true, policy },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } }
  )
}
