import { NextRequest, NextResponse } from 'next/server'
import { appendClearClientCookiesHeaders } from '@/lib/auth/clientSession'

export async function OPTIONS() {
  return new NextResponse(null, { status: 204 })
}

export async function POST(request: NextRequest) {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const res = new NextResponse(null, { status: 204 })
  appendClearClientCookiesHeaders(
    res,
    host,
    request.headers.get('x-forwarded-proto') || 'https',
    request.headers.get('x-forwarded-host')
  )
  return res
}

