import { Suspense } from "react"
import { RegisterForm } from "@/components/register-form"
import { CustomerAuthSplitLayout } from "@/components/auth/customer-auth-showcase"

export const dynamic = "force-dynamic"
export const revalidate = 0

export default function RegisterPage() {
  return (
    <CustomerAuthSplitLayout mode="register">
      <Suspense
        fallback={
          <div className="h-64 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex items-center justify-center text-sm text-slate-500">
            Loading Registration...
          </div>
        }
      >
        <RegisterForm />
      </Suspense>
    </CustomerAuthSplitLayout>
  )
}
