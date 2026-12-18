import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { ClientHeader } from '@/components/layout/client-header'
import { PortalAccessGuard } from '@/components/layout/portal-access-guard'
import { resolveVerifiedUserFromCookiesOrHeader } from '@/lib/auth/clientSession'
import { createAdminClient } from '@/lib/supabase/server'
import { verifyRegisteredClientAccount } from '@/lib/security/authGuard'

export const dynamic = 'force-dynamic'

export default async function MainLayout({ children }: { children: React.ReactNode }) {
  const cookieStore = await cookies()
  const resolved = await resolveVerifiedUserFromCookiesOrHeader(cookieStore.getAll())
  if (!resolved?.user?.id || !resolved?.user?.email) {
    redirect('/api/auth/logout?redirect=%2Flogin')
  }

  const adminClient = createAdminClient()
  const regCheck = await verifyRegisteredClientAccount(
    adminClient,
    resolved.user.id,
    resolved.user.email
  )
  if (!regCheck.allowed || !regCheck.profile) {
    redirect('/api/auth/logout?redirect=%2Flogin%3Ferror%3Dunregistered')
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100dvh', overflow: 'hidden' }}>
      <div style={{ flexShrink: 0 }}>
        <ClientHeader />
      </div>
      <main style={{ flex: '1 1 0', minHeight: 0, overflowY: 'auto' }}>
        <PortalAccessGuard>{children}</PortalAccessGuard>
      </main>
    </div>
  )
}
