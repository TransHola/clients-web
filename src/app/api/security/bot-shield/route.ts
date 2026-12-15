import { NextRequest, NextResponse } from 'next/server'
import {
  checkSlidingIpRateLimit,
  createBotShieldChallenge,
  extractShieldClientIp,
} from '@/lib/security/bot-shield'

export const dynamic = 'force-dynamic'

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  'Cache-Control': 'no-store, no-cache, must-revalidate',
}

export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: CORS_HEADERS })
}

export async function GET(request: NextRequest) {
  const clientIp = extractShieldClientIp(request.headers)
  const limit = checkSlidingIpRateLimit(clientIp, 'bot_shield_issue', 40, 60_000)
  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many verification requests. Please wait briefly.' },
      {
        status: 429,
        headers: {
          ...CORS_HEADERS,
          'Retry-After': String(limit.retryAfterSeconds),
        },
      }
    )
  }

  const action = request.nextUrl.searchParams.get('action') || 'form_submit'
  const challenge = createBotShieldChallenge(action)

  return NextResponse.json(
    { ok: true, challenge },
    { status: 200, headers: CORS_HEADERS }
  )
}
