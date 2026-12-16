import { Suspense } from "react"
import { ResetPasswordForm } from "@/components/reset-password-form"
import { CustomerAuthSplitLayout } from "@/components/auth/customer-auth-showcase"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default function ResetPasswordPage() {
  return (
    <CustomerAuthSplitLayout mode="reset">
      <Suspense
        fallback={
          <div className="h-64 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-sm text-slate-500">
            Loading Account Recovery...
          </div>
        }
      >
        <ResetPasswordForm />
      </Suspense>
    </CustomerAuthSplitLayout>
  )
}
