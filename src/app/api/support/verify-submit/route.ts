import { NextRequest, NextResponse } from 'next/server'
import {
  extractShieldClientIp,
  verifyBotShieldSubmission,
} from '@/lib/security/bot-shield'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const clientIp = extractShieldClientIp(request.headers)
  const body = await request.json().catch(() => ({}))
  const action = String(body?.action || 'support_ticket')
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '')

  const shield = await verifyBotShieldSubmission({
    token: body?.botShieldToken,
    honeypot: body?.honeypot,
    expectedAction: action,
    clientIp,
    rateLimitScope: `client_support_${action}`,
    maxRequestsPerMinute: 8,
    requireToken: true,
  })

  if (!shield.allowed) {
    return NextResponse.json(
      { ok: false, error: shield.error || 'Bot verification failed.' },
      { status: shield.status || 403 }
    )
  }

  return NextResponse.json({ ok: true }, { status: 200 })
}
