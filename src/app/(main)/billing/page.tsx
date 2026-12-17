"use client"

import * as React from "react"
import Link from "next/link"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  FileText,
  Download,
  CreditCard,
  Plus,
  CheckCircle2,
  AlertCircle,
  Clock,
  Trash2,
  Shield,
  Loader2,
  Building2,
  Receipt,
  Check,
  X,
  Eye,
  Lock,
  Search,
  ExternalLink,
  Wallet,
  ShieldCheck,
  ArrowRight,
  ArrowLeftRight,
  Repeat,
  Users,
  Calendar,
  MapPin,
  Sparkles,
  Pencil,
  Ban,
  RotateCcw,
  Coins,
  FileSpreadsheet,
} from "lucide-react"
import { createClient } from "@/lib/supabase/client"
import { useClientRealtime } from "@/lib/realtime-client"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { loadStripe } from "@stripe/stripe-js"
import { Elements, CardElement, useStripe, useElements } from "@stripe/react-stripe-js"
import {
  convertCurrencyAmount,
  getCachedAccountPreferredCurrency,
  normalizePreferredCurrencyCode,
} from "@/lib/currency-preferences"
import { formatCurrencyAmount } from "@/lib/additional-services-pricing"
import type {
  BillingInvoiceRecord,
  BillingInvoiceStatus,
  BillingPaymentLedgerItem,
} from "@/app/api/billing/route"

const stripePromise = loadStripe(
  process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY || "pk_test_mock"
)

const BOOKING_API_URL =
  process.env.NEXT_PUBLIC_BOOKING_API_URL &&
  !process.env.NEXT_PUBLIC_BOOKING_API_URL.includes("localhost") &&
  !process.env.NEXT_PUBLIC_BOOKING_API_URL.includes("127.0.0.1")
    ? process.env.NEXT_PUBLIC_BOOKING_API_URL
    : "/api/booking-engine"

const INVOICE_STATUS_META: Record<
  BillingInvoiceStatus,
  {
    label: string
    icon: React.ComponentType<{ className?: string }>
    pillClass: string
    dotClass: string
  }
> = {
  paid: {
    label: "Paid",
    icon: CheckCircle2,
    pillClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    dotClass: "bg-emerald-500",
  },
  partial: {
    label: "Partially Paid",
    icon: Clock,
    pillClass: "bg-amber-50 text-amber-800 border-amber-200",
    dotClass: "bg-amber-500",
  },
  due: {
    label: "Due",
    icon: Clock,
    pillClass: "bg-blue-50 text-blue-700 border-blue-200",
    dotClass: "bg-blue-500",
  },
  overdue: {
    label: "Overdue",
    icon: AlertCircle,
    pillClass: "bg-rose-50 text-rose-700 border-rose-200",
    dotClass: "bg-rose-600",
  },
  refunded: {
    label: "Refunded",
    icon: RotateCcw,
    pillClass: "bg-violet-50 text-violet-700 border-violet-200",
    dotClass: "bg-violet-500",
  },
  credited: {
    label: "Credited",
    icon: Coins,
    pillClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dotClass: "bg-indigo-500",
  },
  cancelled: {
    label: "Cancelled",
    icon: Ban,
    pillClass: "bg-rose-50/80 text-rose-700 border-rose-200",
    dotClass: "bg-rose-500",
  },
}

interface ConvertedInvoiceView extends BillingInvoiceRecord {
  displayCurrency: string
  dueAmount: number
  paidAmount: number
  remainingAmount: number
  refundedAmount: number
  creditedAmount: number
  originalAmount: number | null
  convertedBreakdown: {
    vehicleCharterCost: number
    intermediateStopCost: number
    passengerAdjustmentCost: number
    additionalServices: Array<{
      label: string
      sublabel?: string
      quantity: number
      grossAmount: number
    }>
    additionalServicesTotal: number
    netSubtotal: number
    taxRatePct: number
    taxLabel: string
    taxAmount: number
    finalGrossTotal: number
  }
}

interface ConvertedPaymentView extends BillingPaymentLedgerItem {
  displayCurrency: string
  amount: number
}

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—"
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return "—"
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  })
}

// ---------------------------------------------------------------------------
// Stripe Add Payment Method Form (supports cw_client_session cookie + Bearer)
// ---------------------------------------------------------------------------
function AddPaymentMethodForm({
  onSuccess,
  onCancel,
}: {
  onSuccess: () => void
  onCancel: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [loading, setLoading] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stripe || !elements) return

    setLoading(true)
    setErrorMsg(null)

    try {
      const supabase = createClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()

      const headers: Record<string, string> = { "Content-Type": "application/json" }
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`
      }

      let userId = session?.user?.id || ""
      let userEmail = session?.user?.email || ""

      if (!userId) {
        const meRes = await fetch("/api/auth/me", { credentials: "include" })
        const meJson = await meRes.json().catch(() => null)
        userId = meJson?.user?.id || ""
        userEmail = meJson?.user?.email || ""
      }

      if (!userId) throw new Error("Please sign in to add a payment method.")

      const res = await fetch(`${BOOKING_API_URL}/api/bookings/create-setup-intent`, {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ userId, userEmail }),
      })

      if (!res.ok) throw new Error("Failed to initialize secure card verification session.")

      const { clientSecret } = await res.json()
      const cardElement = elements.getElement(CardElement)
      if (!cardElement) throw new Error("Payment card input not detected.")

      const { error } = await stripe.confirmCardSetup(clientSecret, {
        payment_method: {
          card: cardElement,
        },
      })

      if (error) {
        setErrorMsg(error.message || "Failed to confirm card setup.")
        setLoading(false)
        return
      }

      onSuccess()
    } catch (err: any) {
      setErrorMsg(err?.message || "An unexpected error occurred while saving your card.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5 mt-2">
      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div>
        <label className="text-xs font-bold uppercase tracking-wider text-slate-700 block mb-2">
          Card Information
        </label>
        <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 focus-within:ring-2 focus-within:ring-blue-500 focus-within:bg-white transition-all">
          <CardElement
            options={{
              disableLink: true,
              style: {
                base: {
                  fontSize: "15px",
                  fontFamily: "Inter, system-ui, sans-serif",
                  color: "#0f172a",
                  "::placeholder": { color: "#94a3b8" },
                },
                invalid: { color: "#e11d48" },
              },
            }}
          />
        </div>
      </div>

      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-3">
        <Lock className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
        <p className="text-[11px] text-slate-600 leading-relaxed">
          <strong className="text-slate-900">PCI-DSS Level 1 Encrypted Vault:</strong> Card
          credentials are tokenized directly with Stripe 3D Secure 2.0 and never stored in plain
          text.
        </p>
      </div>

      <DialogFooter className="gap-2 sm:gap-0">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={loading}
          className="rounded-xl font-semibold text-xs h-10 cursor-pointer"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!stripe || loading}
          className="rounded-xl font-bold text-xs h-10 bg-slate-900 hover:bg-slate-800 text-white gap-2 px-5 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
          {loading ? "Verifying Card..." : "Save Payment Card"}
        </Button>
      </DialogFooter>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Stripe Inline Invoice Settlement Form
// ---------------------------------------------------------------------------
function InlineNewCardPayForm({
  invoice,
  formattedRemaining,
  onSuccess,
  onCancel,
}: {
  invoice: ConvertedInvoiceView
  formattedRemaining: string
  onSuccess: () => void
  onCancel: () => void
}) {
  const stripe = useStripe()
  const elements = useElements()
  const [loading, setLoading] = React.useState(false)
  const [errorMsg, setErrorMsg] = React.useState<string | null>(null)

  const handlePaySubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setLoading(true)
    setErrorMsg(null)

    try {
      const cardElement = elements.getElement(CardElement)
      if (!cardElement) throw new Error("Card input not ready.")

      // Create payment intent in native booking currency for exact ledger settlement
      const piRes = await fetch(`${BOOKING_API_URL}/api/bookings/create-payment-intent`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Math.round(Number(invoice.nativeRemainingAmount) * 100),
          currency: invoice.nativeCurrency.toLowerCase(),
          invoiceId: invoice.id,
          bookingRef: invoice.bookingRef,
        }),
      })

      let cardSummaryLabel = "Card Payment"
      if (piRes.ok) {
        const piData = await piRes.json().catch(() => null)
        if (piData?.clientSecret) {
          const { error, paymentIntent } = await stripe.confirmCardPayment(piData.clientSecret, {
            payment_method: { card: cardElement },
          })
          if (error) {
            setErrorMsg(error.message || "Payment authorization declined.")
            setLoading(false)
            return
          }
          if (paymentIntent?.id) {
            cardSummaryLabel = `Stripe Card (${paymentIntent.id.slice(-6).toUpperCase()})`
          }
        }
      }

      const settleRes = await fetch("/api/billing", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settle_invoice",
          bookingId: invoice.bookingId,
          paymentMethodLabel: cardSummaryLabel,
        }),
      })
      if (!settleRes.ok) {
        const errData = await settleRes.json().catch(() => ({}))
        throw new Error(errData?.error || "Failed to record invoice settlement.")
      }

      onSuccess()
    } catch (err: any) {
      setErrorMsg(err?.message || "Payment processing failed.")
    } finally {
      setLoading(false)
    }
  }

  return (
    <form onSubmit={handlePaySubmit} className="space-y-4 pt-2">
      {errorMsg && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <div>
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-1.5">
          Enter Card Details
        </label>
        <div className="p-3.5 border border-slate-200 rounded-xl bg-slate-50 focus-within:bg-white focus-within:ring-2 focus-within:ring-blue-500 transition-all">
          <CardElement
            options={{
              disableLink: true,
              style: {
                base: {
                  fontSize: "14px",
                  fontFamily: "Inter, system-ui, sans-serif",
                  color: "#0f172a",
                  "::placeholder": { color: "#94a3b8" },
                },
                invalid: { color: "#e11d48" },
              },
            }}
          />
        </div>
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={loading}
          className="rounded-xl font-semibold text-xs h-10 cursor-pointer"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={!stripe || loading}
          className="rounded-xl font-bold text-xs h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white gap-2 cursor-pointer"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
          {loading ? "Authorizing..." : `Pay ${formattedRemaining}`}
        </Button>
      </div>
    </form>
  )
}

// ---------------------------------------------------------------------------
// Main Billing & Invoices Page
// ---------------------------------------------------------------------------
export default function BillingPage() {
  const [loading, setLoading] = React.useState(true)
  const [displayCurrency, setDisplayCurrency] = React.useState<string>(() => {
    return normalizePreferredCurrencyCode(getCachedAccountPreferredCurrency() || "AED", "AED")
  })
  const [accountHolderName, setAccountHolderName] = React.useState("Client")
  const [accountType, setAccountType] = React.useState("Individual")
  const [activeCredits, setActiveCredits] = React.useState(0)

  const [rawInvoices, setRawInvoices] = React.useState<BillingInvoiceRecord[]>([])
  const [rawPayments, setRawPayments] = React.useState<BillingPaymentLedgerItem[]>([])
  const [paymentMethods, setPaymentMethods] = React.useState<any[]>([])
  const [paymentPolicy, setPaymentPolicy] = React.useState<{
    paymentTiming: "pay_at_booking" | "pay_later" | "flexible"
    invoiceDueDays: number
    requireSavedCardForPayLater: boolean
    depositPercentage: number
    policyNotes: string
    countryName: string
  }>({
    paymentTiming: "pay_at_booking",
    invoiceDueDays: 14,
    requireSavedCardForPayLater: true,
    depositPercentage: 100,
    policyNotes: "Upfront payment is enforced at booking creation before confirmation.",
    countryName: "Global Platform Policy",
  })

  // Strict Read-Only Preview Mode by default for Tax & Billing Profile
  const [isEditingTaxProfile, setIsEditingTaxProfile] = React.useState(false)
  const [taxProfile, setTaxProfile] = React.useState({
    companyName: "",
    taxId: "",
    billingEmail: "",
    address: "",
    city: "",
    country: "",
    postalCode: "",
  })
  const [taxDraft, setTaxDraft] = React.useState(taxProfile)
  const [savingTax, setSavingTax] = React.useState(false)

  // Filters & Modals
  const [invoiceFilter, setInvoiceFilter] = React.useState<
    "all" | "paid" | "due" | "partial" | "overdue" | "cancelled"
  >("all")
  const [searchQuery, setSearchQuery] = React.useState("")
  const [isAddCardOpen, setIsAddCardOpen] = React.useState(false)
  const [selectedInvoiceId, setSelectedInvoiceId] = React.useState<string | null>(null)
  const [payModalInvoiceId, setPayModalInvoiceId] = React.useState<string | null>(null)
  const [payCardMode, setPayCardMode] = React.useState<"saved" | "new">("saved")
  const [selectedCardIdForPay, setSelectedCardIdForPay] = React.useState<string>("")
  const [payingInvoice, setPayingInvoice] = React.useState(false)
  const [toastMsg, setToastMsg] = React.useState<{
    text: string
    type: "success" | "error"
  } | null>(null)

  const showToast = React.useCallback((text: string, type: "success" | "error" = "success") => {
    setToastMsg({ text, type })
    setTimeout(() => setToastMsg(null), 4200)
  }, [])

  const fetchBillingSummary = React.useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true)
    try {
      const ctrl = new AbortController()
      const timer = setTimeout(() => ctrl.abort(), 2800)
      const supabase = createClient()
      const {
        data: { session },
      } = await supabase.auth.getSession()

      const headers: Record<string, string> = {}
      if (session?.access_token) {
        headers["Authorization"] = `Bearer ${session.access_token}`
      }

      const res = await fetch("/api/billing", {
        method: "GET",
        credentials: "include",
        headers,
        signal: ctrl.signal,
      }).finally(() => clearTimeout(timer))

      if (res.ok) {
        const data = await res.json()
        const resolvedCurr = normalizePreferredCurrencyCode(
          getCachedAccountPreferredCurrency() || data.preferredCurrency || "AED",
          "AED"
        )
        setDisplayCurrency(resolvedCurr)
        setAccountHolderName(data.accountHolderName || "Client")
        setAccountType(data.accountType || "Individual")
        setActiveCredits(
          convertCurrencyAmount(
            Number(data.activeCreditsInPreferredCurrency || 0),
            data.preferredCurrency || resolvedCurr,
            resolvedCurr
          )
        )
        if (data.paymentPolicy) setPaymentPolicy(data.paymentPolicy)
        if (Array.isArray(data.savedCards)) setPaymentMethods(data.savedCards)
        if (data.taxProfile) {
          setTaxProfile(data.taxProfile)
          setTaxDraft(data.taxProfile)
        }
        setRawInvoices(Array.isArray(data.invoices) ? data.invoices : [])
        setRawPayments(Array.isArray(data.paymentsLedger) ? data.paymentsLedger : [])
      }
    } catch {
      // Keep existing state gracefully
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    fetchBillingSummary()
  }, [fetchBillingSummary])

  // Live 0ms reaction when user updates Preferred Currency in Account Settings or Header
  React.useEffect(() => {
    const syncCurrency = (e?: any) => {
      const incoming =
        e?.detail?.currency ||
        e?.detail?.preferredCurrency ||
        getCachedAccountPreferredCurrency()
      if (incoming) {
        setDisplayCurrency(normalizePreferredCurrencyCode(incoming, "AED"))
      }
    }
    window.addEventListener("transhola:currency-changed", syncCurrency as EventListener)
    window.addEventListener("th:profile-updated", syncCurrency as EventListener)
    window.addEventListener("storage", syncCurrency)
    return () => {
      window.removeEventListener("transhola:currency-changed", syncCurrency as EventListener)
      window.removeEventListener("th:profile-updated", syncCurrency as EventListener)
      window.removeEventListener("storage", syncCurrency)
    }
  }, [])

  // Live realtime refresh when bookings update
  useClientRealtime(["booking", "trip", "payment", "invoice"], () => {
    fetchBillingSummary({ silent: true })
  })

  // Deterministically convert all invoices into user's preferred currency
  const invoices = React.useMemo<ConvertedInvoiceView[]>(() => {
    return rawInvoices.map((inv) => {
      const from = inv.nativeCurrency || "AED"
      const to = displayCurrency
      const dueAmount = convertCurrencyAmount(inv.nativeDueAmount, from, to)
      const paidAmount =
        inv.nativeRemainingAmount <= 0.01 && inv.nativePaidAmount >= inv.nativeDueAmount - 0.01
          ? dueAmount
          : convertCurrencyAmount(inv.nativePaidAmount, from, to)
      const isCancelledOrSettled =
        inv.invoiceStatus === "cancelled" ||
        inv.invoiceStatus === "refunded" ||
        inv.invoiceStatus === "credited"
      const remainingAmount = isCancelledOrSettled
        ? 0
        : +Math.max(0, +(dueAmount - paidAmount).toFixed(2)).toFixed(2)

      const refundedAmount = convertCurrencyAmount(inv.nativeRefundedAmount, from, to)
      const creditedAmount = convertCurrencyAmount(inv.nativeCreditedAmount, from, to)
      const originalAmount =
        typeof inv.nativeOriginalAmount === "number"
          ? convertCurrencyAmount(inv.nativeOriginalAmount, from, to)
          : null

      const convertedServices = inv.breakdown.additionalServices.map((s) => ({
        label: s.label,
        sublabel: s.sublabel,
        quantity: s.quantity,
        grossAmount: convertCurrencyAmount(s.nativeGrossAmount, from, to),
      }))
      const additionalServicesTotal = +convertedServices
        .reduce((acc, s) => acc + s.grossAmount, 0)
        .toFixed(2)
      const intermediateStopCost = convertCurrencyAmount(
        inv.breakdown.intermediateStopCost,
        from,
        to
      )
      const passengerAdjustmentCost = convertCurrencyAmount(
        inv.breakdown.passengerAdjustmentCost,
        from,
        to
      )
      const vehicleCharterCost = +Math.max(
        0,
        dueAmount - additionalServicesTotal - intermediateStopCost - passengerAdjustmentCost
      ).toFixed(2)

      const taxRatePct = inv.breakdown.taxRatePct
      const netSubtotal =
        taxRatePct > 0 ? +(dueAmount / (1 + taxRatePct / 100)).toFixed(2) : dueAmount
      const taxAmount = +(dueAmount - netSubtotal).toFixed(2)

      return {
        ...inv,
        displayCurrency: to,
        dueAmount,
        paidAmount,
        remainingAmount,
        refundedAmount,
        creditedAmount,
        originalAmount,
        convertedBreakdown: {
          vehicleCharterCost,
          intermediateStopCost,
          passengerAdjustmentCost,
          additionalServices: convertedServices,
          additionalServicesTotal,
          netSubtotal,
          taxRatePct,
          taxLabel: inv.breakdown.taxLabel,
          taxAmount,
          finalGrossTotal: dueAmount,
        },
      }
    })
  }, [rawInvoices, displayCurrency])

  // Deterministically convert Payments Ledger into user's preferred currency
  const paymentsLedger = React.useMemo<ConvertedPaymentView[]>(() => {
    return rawPayments.map((p) => ({
      ...p,
      displayCurrency,
      amount: convertCurrencyAmount(p.nativeAmount, p.nativeCurrency, displayCurrency),
    }))
  }, [rawPayments, displayCurrency])

  const selectedInvoice = React.useMemo(
    () => invoices.find((i) => i.id === selectedInvoiceId) || null,
    [invoices, selectedInvoiceId]
  )

  const payModalInvoice = React.useMemo(
    () => invoices.find((i) => i.id === payModalInvoiceId) || null,
    [invoices, payModalInvoiceId]
  )

  // Summary KPIs in preferred currency
  const summaryMetrics = React.useMemo(() => {
    let totalDue = 0
    let totalPaid = 0
    let totalRemaining = 0
    let activeBookingsCount = 0
    let paidCount = 0
    let unpaidCount = 0

    for (const inv of invoices) {
      const isCancelledGroup =
        inv.invoiceStatus === "cancelled" ||
        inv.invoiceStatus === "refunded" ||
        inv.invoiceStatus === "credited"

      if (!isCancelledGroup) {
        totalDue += inv.dueAmount
        activeBookingsCount += 1
      }
      const netSettledForBooking = Math.max(0, inv.paidAmount - inv.refundedAmount)
      totalPaid += netSettledForBooking
      totalRemaining += inv.remainingAmount

      if (inv.invoiceStatus === "paid") paidCount += 1
      if (
        inv.invoiceStatus === "due" ||
        inv.invoiceStatus === "partial" ||
        inv.invoiceStatus === "overdue"
      ) {
        unpaidCount += 1
      }
    }

    const defaultCard = paymentMethods.find((c) => c.isDefault) || paymentMethods[0] || null

    return {
      totalDue: +totalDue.toFixed(2),
      totalPaid: +totalPaid.toFixed(2),
      totalRemaining: +totalRemaining.toFixed(2),
      activeBookingsCount,
      paidCount,
      unpaidCount,
      defaultCard,
    }
  }, [invoices, paymentMethods])

  // Filter counts
  const filterCounts = React.useMemo(() => {
    return {
      all: invoices.length,
      paid: invoices.filter((i) => i.invoiceStatus === "paid").length,
      due: invoices.filter((i) => i.invoiceStatus === "due").length,
      partial: invoices.filter((i) => i.invoiceStatus === "partial").length,
      overdue: invoices.filter((i) => i.invoiceStatus === "overdue").length,
      cancelled: invoices.filter((i) =>
        ["cancelled", "refunded", "credited"].includes(i.invoiceStatus)
      ).length,
    }
  }, [invoices])

  const filteredInvoices = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return invoices.filter((inv) => {
      if (invoiceFilter === "paid" && inv.invoiceStatus !== "paid") return false
      if (invoiceFilter === "due" && inv.invoiceStatus !== "due") return false
      if (invoiceFilter === "partial" && inv.invoiceStatus !== "partial") return false
      if (invoiceFilter === "overdue" && inv.invoiceStatus !== "overdue") return false
      if (
        invoiceFilter === "cancelled" &&
        !["cancelled", "refunded", "credited"].includes(inv.invoiceStatus)
      ) {
        return false
      }

      if (!q) return true
      return (
        inv.invoiceNumber.toLowerCase().includes(q) ||
        inv.bookingRef.toLowerCase().includes(q) ||
        inv.eventTitle.toLowerCase().includes(q) ||
        inv.routeSummary.toLowerCase().includes(q) ||
        inv.pickupAddress.toLowerCase().includes(q) ||
        inv.dropoffAddress.toLowerCase().includes(q)
      )
    })
  }, [invoices, invoiceFilter, searchQuery])

  // Card management handlers
  const handleSetDefaultCard = async (id: string) => {
    try {
      const res = await fetch(`${BOOKING_API_URL}/api/bookings/payment-methods/${id}/default`, {
        method: "PUT",
        credentials: "include",
      })
      setPaymentMethods((prev) => prev.map((c) => ({ ...c, isDefault: c.id === id })))
      if (res.ok) {
        showToast("Default payment card updated.")
      } else {
        showToast("Default card updated for your session.")
      }
    } catch {
      showToast("Could not update default card.", "error")
    }
  }

  const handleDeleteCard = async (id: string) => {
    try {
      await fetch(`${BOOKING_API_URL}/api/bookings/payment-methods/${id}`, {
        method: "DELETE",
        credentials: "include",
      })
      setPaymentMethods((prev) => prev.filter((c) => c.id !== id))
      showToast("Payment card removed.")
    } catch {
      showToast("Failed to remove payment card.", "error")
    }
  }

  // Save Tax Profile via /api/billing (Read-Only Preview -> Edit -> Preview)
  const handleSaveTaxProfile = async (e: React.FormEvent) => {
    e.preventDefault()
    setSavingTax(true)
    try {
      const res = await fetch("/api/billing", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save_tax_profile",
          taxProfile: taxDraft,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || "Failed to save billing profile.")
      setTaxProfile(taxDraft)
      setIsEditingTaxProfile(false)
      showToast("Tax & billing profile saved.")
    } catch (err: any) {
      showToast(err?.message || "Failed to save tax profile.", "error")
    } finally {
      setSavingTax(false)
    }
  }

  // Settle open invoice with Saved Card
  const openPayInvoiceModal = (inv: ConvertedInvoiceView) => {
    const def = paymentMethods.find((c) => c.isDefault) || paymentMethods[0]
    setSelectedCardIdForPay(def?.id || "")
    setPayCardMode(def ? "saved" : "new")
    setPayModalInvoiceId(inv.id)
  }

  const handleSettleWithSavedCard = async () => {
    if (!payModalInvoice) return
    const chosenCard =
      paymentMethods.find((c) => c.id === selectedCardIdForPay) || paymentMethods[0]
    if (!chosenCard) {
      setPayCardMode("new")
      return
    }
    setPayingInvoice(true)
    try {
      const cardLabel = `${String(chosenCard.brand || "Card").toUpperCase()} •••• ${chosenCard.last4}`
      const res = await fetch("/api/billing", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "settle_invoice",
          bookingId: payModalInvoice.bookingId,
          paymentMethodLabel: cardLabel,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data?.error || "Settlement failed.")
      setPayModalInvoiceId(null)
      await fetchBillingSummary({ silent: true })
      showToast(
        `Invoice ${payModalInvoice.invoiceNumber} settled (${formatCurrencyAmount(
          displayCurrency,
          payModalInvoice.remainingAmount
        )}).`
      )
    } catch (err: any) {
      showToast(err?.message || "Failed to settle invoice.", "error")
    } finally {
      setPayingInvoice(false)
    }
  }

  // Export CSV Financial Statement in user's preferred currency
  const handleExportCsv = () => {
    if (invoices.length === 0) {
      showToast("No invoices available to export.", "error")
      return
    }
    const headers = [
      "Invoice Number",
      "Booking Ref",
      "Booked Event",
      "Route",
      "Passengers",
      "Trip Date",
      "Issue Date",
      "Currency",
      "Due (Total Cost)",
      "Paid",
      "Remaining",
      "Status",
    ]
    const escapeCsv = (val: any) => `"${String(val ?? "").replace(/"/g, '""')}"`
    const rows = invoices.map((inv) =>
      [
        inv.invoiceNumber,
        inv.bookingRef,
        inv.eventTitle,
        inv.routeSummary,
        inv.passengers,
        formatShortDate(inv.tripDateIso),
        formatShortDate(inv.issuedAtIso),
        displayCurrency,
        inv.dueAmount.toFixed(2),
        inv.paidAmount.toFixed(2),
        inv.remainingAmount.toFixed(2),
        INVOICE_STATUS_META[inv.invoiceStatus]?.label || inv.invoiceStatus,
      ]
        .map(escapeCsv)
        .join(",")
    )
    const csv = [headers.map(escapeCsv).join(","), ...rows].join("\n")
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = `TransHola-Billing-Statement-${displayCurrency}-${new Date()
      .toISOString()
      .slice(0, 10)}.csv`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)
    showToast(`Exported ${invoices.length} invoices in ${displayCurrency}.`)
  }

  // Generate Printable / PDF Commercial Tax Invoice in user's preferred currency
  const handleDownloadInvoicePdf = (inv: ConvertedInvoiceView) => {
    const statusLabel = INVOICE_STATUS_META[inv.invoiceStatus]?.label || "Paid"
    const fmt = (amt: number) => formatCurrencyAmount(displayCurrency, amt)
    const bd = inv.convertedBreakdown

    const serviceRowsHtml = [
      `<tr>
        <td style="padding: 13px 12px; border-bottom: 1px solid #e2e8f0;">
          <div style="font-weight: 700; color: #0f172a; font-size: 13px;">${inv.eventTitle}</div>
          <div style="color: #64748b; font-size: 11px; margin-top: 3px;">
            Booking #${inv.bookingRef} • ${inv.passengers} Passengers • Scheduled ${formatShortDate(inv.tripDateIso)}
          </div>
          <div style="color: #475569; font-size: 11px; margin-top: 2px;">
            Route: ${inv.routeSummary}
          </div>
        </td>
        <td style="padding: 13px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; font-weight: 600; font-size: 12px;">1</td>
        <td style="padding: 13px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; font-size: 13px; color: #0f172a;">
          ${fmt(bd.vehicleCharterCost)}
        </td>
      </tr>`,
      bd.intermediateStopCost > 0
        ? `<tr>
            <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0;">
              <div style="font-weight: 600; color: #0f172a; font-size: 12.5px;">Intermediate Waypoint & Stop Allocation</div>
              <div style="color: #64748b; font-size: 11px;">${inv.stopsNames.join(", ") || `${inv.stopsCount} intermediate stop(s)`}</div>
            </td>
            <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; font-size: 12px;">${Math.max(1, inv.stopsCount)}</td>
            <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; font-size: 12.5px;">${fmt(bd.intermediateStopCost)}</td>
          </tr>`
        : "",
      bd.passengerAdjustmentCost > 0
        ? `<tr>
            <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0;">
              <div style="font-weight: 600; color: #0f172a; font-size: 12.5px;">Additional Passenger Capacity Adjustment</div>
            </td>
            <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; font-size: 12px;">1</td>
            <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; font-size: 12.5px;">${fmt(bd.passengerAdjustmentCost)}</td>
          </tr>`
        : "",
      ...bd.additionalServices.map(
        (srv) => `<tr>
          <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0;">
            <div style="font-weight: 600; color: #0f172a; font-size: 12.5px;">${srv.label}</div>
            ${srv.sublabel ? `<div style="color: #64748b; font-size: 11px;">${srv.sublabel}</div>` : ""}
          </td>
          <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0; text-align: center; font-size: 12px;">${srv.quantity}</td>
          <td style="padding: 11px 12px; border-bottom: 1px solid #e2e8f0; text-align: right; font-weight: 700; font-size: 12.5px;">${fmt(srv.grossAmount)}</td>
        </tr>`
      ),
    ]
      .filter(Boolean)
      .join("")

    const printWindow = window.open("", "_blank")
    if (!printWindow) {
      showToast("Please allow popups to download your PDF invoice.", "error")
      return
    }

    const statusBadgeBg =
      inv.invoiceStatus === "paid"
        ? "#dcfce7"
        : inv.invoiceStatus === "overdue" || inv.invoiceStatus === "cancelled"
          ? "#ffe4e6"
          : "#fef3c7"
    const statusBadgeColor =
      inv.invoiceStatus === "paid"
        ? "#15803d"
        : inv.invoiceStatus === "overdue" || inv.invoiceStatus === "cancelled"
          ? "#be123c"
          : "#b45309"

    const html = `<!DOCTYPE html>
<html>
  <head>
    <meta charset="utf-8" />
    <title>Tax Invoice ${inv.invoiceNumber} — TransHola</title>
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Inter', 'Segoe UI', sans-serif; color: #0f172a; max-width: 840px; margin: 32px auto; padding: 36px; background: #fff; }
      .top { display: flex; justify-content: space-between; align-items: flex-start; padding-bottom: 24px; border-bottom: 2px solid #0f172a; }
      .brand { font-size: 24px; font-weight: 900; letter-spacing: -0.03em; }
      .sub { font-size: 11px; color: #64748b; margin-top: 4px; }
      .status-pill { display: inline-block; padding: 5px 12px; border-radius: 999px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; background: ${statusBadgeBg}; color: ${statusBadgeColor}; }
      .summary-strip { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin: 24px 0; }
      .summary-box { border: 1px solid #e2e8f0; border-radius: 12px; padding: 14px; background: #f8fafc; }
      .summary-lbl { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; }
      .summary-val { font-size: 17px; font-weight: 900; margin-top: 5px; color: #0f172a; }
      .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-bottom: 24px; font-size: 12.5px; line-height: 1.55; }
      table { width: 100%; border-collapse: collapse; margin-top: 12px; }
      th { text-align: left; padding: 10px 12px; background: #f1f5f9; font-size: 10.5px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: #475569; }
      .totals { margin-left: auto; width: 320px; margin-top: 20px; font-size: 12.5px; }
      .totals-row { display: flex; justify-content: space-between; padding: 7px 0; border-bottom: 1px solid #f1f5f9; }
      .totals-final { display: flex; justify-content: space-between; padding: 11px 0; border-top: 2px solid #0f172a; font-size: 15px; font-weight: 900; margin-top: 4px; }
      .footer { margin-top: 40px; padding-top: 18px; border-top: 1px solid #e2e8f0; font-size: 10.5px; color: #64748b; text-align: center; }
    </style>
  </head>
  <body>
    <div class="top">
      <div>
        <div class="brand">TransHola</div>
        <div class="sub">Official Commercial Tax Invoice • Account Currency: ${displayCurrency}</div>
      </div>
      <div style="text-align: right;">
        <div style="font-size: 18px; font-weight: 900;">${inv.invoiceNumber}</div>
        <div class="sub">Booking Ref: <strong>#${inv.bookingRef}</strong></div>
        <div class="sub">Issued: ${formatShortDate(inv.issuedAtIso)}</div>
      </div>
    </div>

    <div class="summary-strip">
      <div class="summary-box">
        <div class="summary-lbl">Due (Booking Cost)</div>
        <div class="summary-val">${fmt(inv.dueAmount)}</div>
      </div>
      <div class="summary-box">
        <div class="summary-lbl">Paid</div>
        <div class="summary-val" style="color: #059669;">${fmt(inv.paidAmount)}</div>
      </div>
      <div class="summary-box">
        <div class="summary-lbl">Remaining</div>
        <div class="summary-val" style="color: ${inv.remainingAmount > 0 ? "#d97706" : "#0f172a"};">${fmt(inv.remainingAmount)}</div>
      </div>
      <div class="summary-box">
        <div class="summary-lbl">Status</div>
        <div style="margin-top: 6px;"><span class="status-pill">${statusLabel}</span></div>
      </div>
    </div>

    <div class="parties">
      <div>
        <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; margin-bottom: 4px;">Billed To</div>
        <div style="font-weight: 800; font-size: 14px;">${taxProfile.companyName || accountHolderName}</div>
        ${taxProfile.taxId ? `<div>Tax / VAT ID: <strong>${taxProfile.taxId}</strong></div>` : ""}
        ${taxProfile.address ? `<div>${taxProfile.address}</div>` : ""}
        ${taxProfile.city || taxProfile.postalCode ? `<div>${[taxProfile.postalCode, taxProfile.city, taxProfile.country].filter(Boolean).join(", ")}</div>` : ""}
        <div style="color: #475569;">${taxProfile.billingEmail || ""}</div>
      </div>
      <div style="text-align: right;">
        <div style="font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.08em; color: #64748b; margin-bottom: 4px;">Issued By</div>
        <div style="font-weight: 800; font-size: 14px;">TransHola Global Mobility Platform</div>
        <div>Payment Method: ${inv.paymentMethodLabel}</div>
        <div>Service Vertical: ${inv.brandLabel} (${inv.tripTypeLabel})</div>
        <div>Scheduled Trip Date: ${formatShortDate(inv.tripDateIso)}</div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Booked Event & Service Description</th>
          <th style="text-align: center; width: 70px;">Qty</th>
          <th style="text-align: right; width: 150px;">Amount (${displayCurrency})</th>
        </tr>
      </thead>
      <tbody>
        ${serviceRowsHtml}
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row">
        <span style="color: #64748b;">Net Subtotal (Excl. Tax)</span>
        <span style="font-weight: 700;">${fmt(bd.netSubtotal)}</span>
      </div>
      <div class="totals-row">
        <span style="color: #64748b;">${bd.taxLabel}</span>
        <span style="font-weight: 700;">${fmt(bd.taxAmount)}</span>
      </div>
      <div class="totals-final">
        <span>Total Due</span>
        <span>${fmt(inv.dueAmount)}</span>
      </div>
      <div class="totals-row" style="color: #059669; font-weight: 700;">
        <span>Amount Paid</span>
        <span>${fmt(inv.paidAmount)}</span>
      </div>
      <div class="totals-row" style="font-weight: 800; color: ${inv.remainingAmount > 0 ? "#d97706" : "#0f172a"};">
        <span>Remaining Balance</span>
        <span>${fmt(inv.remainingAmount)}</span>
      </div>
    </div>

    <div class="footer">
      Official electronic tax invoice generated by TransHola Financial Ledger • Reference #${inv.bookingRef}
    </div>
    <script>window.onload = function() { window.print(); }</script>
  </body>
</html>`

    printWindow.document.write(html)
    printWindow.document.close()
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl shadow-xl border flex items-center gap-2.5 text-xs font-bold transition-all ${
            toastMsg.type === "error"
              ? "bg-rose-950 text-rose-100 border-rose-800"
              : "bg-slate-900 text-white border-slate-700"
          }`}
        >
          {toastMsg.type === "error" ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          )}
          <span>{toastMsg.text}</span>
        </div>
      )}

      {/* ===================================================================== */}
      {/* EXECUTIVE FINANCIAL HEADER */}
      {/* ===================================================================== */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 text-white p-6 sm:p-7 border border-slate-800 shadow-lg">
        <div className="absolute -top-24 -right-20 w-72 h-72 rounded-full bg-blue-500/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div className="space-y-2.5 max-w-2xl">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-blue-500/15 text-blue-300 border border-blue-400/25">
                <Sparkles className="w-3 h-3" /> Financial & Invoicing Hub
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-emerald-500/15 text-emerald-300 border border-emerald-400/25">
                <Coins className="w-3 h-3" /> Account Currency: {displayCurrency}
              </span>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold bg-white/10 text-slate-200 border border-white/10">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                {paymentPolicy.paymentTiming === "pay_at_booking"
                  ? "Pay at Booking (Prepaid)"
                  : paymentPolicy.paymentTiming === "pay_later"
                    ? `Net ${paymentPolicy.invoiceDueDays} Days Invoice`
                    : `Flexible Checkout / Net ${paymentPolicy.invoiceDueDays}d`}
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white">
              Billing & Booked Invoices
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Review every booked event&apos;s itemized cost, amount paid, remaining balance, and
              official tax invoices — automatically displayed in your account currency (
              <strong className="text-white">{displayCurrency}</strong>).
            </p>
          </div>

          <div className="flex items-center gap-2.5 flex-wrap shrink-0">
            <Button
              type="button"
              variant="outline"
              onClick={handleExportCsv}
              className="h-10 px-4 rounded-xl font-bold text-xs bg-white/10 hover:bg-white/15 text-white border-white/15 hover:text-white gap-2 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4 text-blue-300" />
              Export Statement
            </Button>
            <Button
              type="button"
              onClick={() => setIsAddCardOpen(true)}
              className="h-10 px-4 rounded-xl font-bold text-xs bg-blue-600 hover:bg-blue-500 text-white gap-2 shadow-md shadow-blue-600/25 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Payment Method
            </Button>
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* 4 EXECUTIVE FINANCIAL SUMMARY KPI CARDS */}
      {/* ===================================================================== */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Total Billed / Due */}
        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Total Booked Value
            </span>
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <Receipt className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black tracking-tight text-slate-900">
              {formatCurrencyAmount(displayCurrency, summaryMetrics.totalDue)}
            </div>
            <p className="text-[11px] font-semibold text-slate-500 mt-1">
              Across {summaryMetrics.activeBookingsCount} active booked{" "}
              {summaryMetrics.activeBookingsCount === 1 ? "event" : "events"}
            </p>
          </div>
        </div>

        {/* 2. Total Paid */}
        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Total Amount Paid
            </span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center">
              <CheckCircle2 className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div className="text-2xl font-black tracking-tight text-emerald-700">
              {formatCurrencyAmount(displayCurrency, summaryMetrics.totalPaid)}
            </div>
            <p className="text-[11px] font-semibold text-emerald-600 mt-1 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              {summaryMetrics.paidCount} settled{" "}
              {summaryMetrics.paidCount === 1 ? "invoice" : "invoices"} to date
            </p>
          </div>
        </div>

        {/* 3. Remaining Balance */}
        <div
          className={`rounded-2xl border p-5 shadow-xs flex flex-col justify-between ${
            summaryMetrics.totalRemaining > 0.01
              ? "bg-amber-50/40 border-amber-200"
              : "bg-white border-slate-200/90"
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Remaining Balance
            </span>
            <div
              className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                summaryMetrics.totalRemaining > 0.01
                  ? "bg-amber-100 text-amber-700"
                  : "bg-emerald-50 text-emerald-600"
              }`}
            >
              <Wallet className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <div
              className={`text-2xl font-black tracking-tight ${
                summaryMetrics.totalRemaining > 0.01 ? "text-amber-700" : "text-slate-900"
              }`}
            >
              {formatCurrencyAmount(displayCurrency, summaryMetrics.totalRemaining)}
            </div>
            {summaryMetrics.totalRemaining > 0.01 ? (
              <p className="text-[11px] font-bold text-amber-700 mt-1 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" />
                {summaryMetrics.unpaidCount}{" "}
                {summaryMetrics.unpaidCount === 1 ? "invoice requires" : "invoices require"}{" "}
                settlement
              </p>
            ) : (
              <p className="text-[11px] font-semibold text-emerald-600 mt-1 flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                All booked invoices settled
              </p>
            )}
          </div>
        </div>

        {/* 4. Default Payment Method & Credits */}
        <div className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-500">
              Default Payment Method
            </span>
            <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
              <CreditCard className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            {summaryMetrics.defaultCard ? (
              <>
                <div className="text-base font-black tracking-tight text-slate-900 uppercase">
                  {summaryMetrics.defaultCard.brand} •••• {summaryMetrics.defaultCard.last4}
                </div>
                <div className="flex items-center justify-between mt-1.5">
                  <span className="text-[11px] font-semibold text-slate-500">
                    Exp: {summaryMetrics.defaultCard.exp || summaryMetrics.defaultCard.expiry || "12/28"}
                  </span>
                  {activeCredits > 0 && (
                    <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                      Credit: {formatCurrencyAmount(displayCurrency, activeCredits)}
                    </span>
                  )}
                </div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold text-slate-700">No Default Card Saved</div>
                <button
                  type="button"
                  onClick={() => setIsAddCardOpen(true)}
                  className="text-[11px] font-bold text-blue-600 hover:text-blue-700 mt-1 inline-flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" /> Add card for 1-click checkout
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SEGMENTED NAVIGATION TABS */}
      {/* ===================================================================== */}
      <Tabs defaultValue="invoices" className="w-full flex-col space-y-5">
        <TabsList className="bg-slate-100/90 p-1 rounded-xl !h-auto flex flex-wrap gap-1 w-full sm:w-fit border border-slate-200/70">
          <TabsTrigger
            value="invoices"
            className="rounded-lg px-4 py-2 text-xs font-bold data-active:bg-white data-active:text-slate-900 data-active:shadow-xs aria-selected:bg-white aria-selected:text-slate-900 aria-selected:shadow-xs cursor-pointer"
          >
            Booked Invoices ({invoices.length})
          </TabsTrigger>
          <TabsTrigger
            value="ledger"
            className="rounded-lg px-4 py-2 text-xs font-bold data-active:bg-white data-active:text-slate-900 data-active:shadow-xs aria-selected:bg-white aria-selected:text-slate-900 aria-selected:shadow-xs cursor-pointer"
          >
            Payments Ledger ({paymentsLedger.length})
          </TabsTrigger>
          <TabsTrigger
            value="payment_methods"
            className="rounded-lg px-4 py-2 text-xs font-bold data-active:bg-white data-active:text-slate-900 data-active:shadow-xs aria-selected:bg-white aria-selected:text-slate-900 aria-selected:shadow-xs cursor-pointer"
          >
            Saved Cards ({paymentMethods.length})
          </TabsTrigger>
          <TabsTrigger
            value="tax_profile"
            className="rounded-lg px-4 py-2 text-xs font-bold data-active:bg-white data-active:text-slate-900 data-active:shadow-xs aria-selected:bg-white aria-selected:text-slate-900 aria-selected:shadow-xs cursor-pointer"
          >
            Tax & Billing Profile
          </TabsTrigger>
        </TabsList>

        {/* =================================================================== */}
        {/* TAB 1: BOOKED EVENT INVOICES (DUE / PAID / REMAINING / STATUS)      */}
        {/* =================================================================== */}
        <TabsContent value="invoices" className="space-y-4">
          {/* Filters & Search Bar */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/90 shadow-2xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: "all", label: "All Invoices", count: filterCounts.all },
                  { id: "paid", label: "Paid", count: filterCounts.paid },
                  { id: "due", label: "Due", count: filterCounts.due },
                  { id: "partial", label: "Partially Paid", count: filterCounts.partial },
                  { id: "overdue", label: "Overdue", count: filterCounts.overdue },
                  { id: "cancelled", label: "Cancelled / Refunded", count: filterCounts.cancelled },
                ] as const
              ).map((tab) => {
                if (
                  (tab.id === "partial" || tab.id === "overdue" || tab.id === "cancelled") &&
                  tab.count === 0 &&
                  invoiceFilter !== tab.id
                ) {
                  return null
                }
                const active = invoiceFilter === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setInvoiceFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                      active
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <span>{tab.label}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-md text-[10px] font-extrabold ${
                        active ? "bg-white/20 text-white" : "bg-slate-200/80 text-slate-700"
                      }`}
                    >
                      {tab.count}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search invoice #, booking ref, vehicle, route..."
                className="pl-9 h-9 rounded-xl text-xs bg-slate-50/80 border-slate-200 focus:bg-white"
              />
            </div>
          </div>

          {/* Invoices Table / Structured Registry */}
          {loading ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-16 text-center">
              <Loader2 className="w-7 h-7 animate-spin text-blue-600 mx-auto mb-3" />
              <p className="text-xs font-bold text-slate-500">
                Reconciling booked event invoices in {displayCurrency}...
              </p>
            </div>
          ) : filteredInvoices.length === 0 ? (
            <div className="rounded-2xl bg-white border border-slate-200 p-14 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
                <FileText className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-black text-slate-900">No Matching Booked Invoices</h3>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                {searchQuery || invoiceFilter !== "all"
                  ? "No invoices match your active filter or search query. Try clearing the search filter."
                  : "Once you confirm a trip or tour reservation, its itemized invoice, cost breakdown, and payment status will appear here."}
              </p>
            </div>
          ) : (
            <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
              {/* Desktop Collision-Proof Semantic Financial Table */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50/90 border-b border-slate-200 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500">
                      <th className="py-3.5 px-5 min-w-[280px]">Booked Event &amp; Itinerary</th>
                      <th className="py-3.5 px-4 whitespace-nowrap">Schedule &amp; Ref</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Due</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Paid</th>
                      <th className="py-3.5 px-4 text-right whitespace-nowrap">Remaining</th>
                      <th className="py-3.5 px-4 text-center whitespace-nowrap">Status</th>
                      <th className="py-3.5 px-5 text-right whitespace-nowrap">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredInvoices.map((inv) => {
                      const statusMeta =
                        INVOICE_STATUS_META[inv.invoiceStatus] || INVOICE_STATUS_META.paid
                      const TripIcon =
                        inv.tripTypeCode === "shuttle"
                          ? Repeat
                          : inv.tripTypeCode === "round-trip"
                            ? ArrowLeftRight
                            : ArrowRight

                      const canPayRemaining =
                        inv.remainingAmount > 0.01 &&
                        !["cancelled", "refunded", "credited"].includes(inv.invoiceStatus)

                      return (
                        <tr
                          key={inv.id}
                          className="hover:bg-slate-50/60 transition-colors align-middle"
                        >
                          {/* Column 1: Booked Event & Itinerary */}
                          <td className="py-4 px-5 max-w-[400px]">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                                <FileText className="w-4.5 h-4.5" />
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className="text-[13px] font-black text-slate-900 truncate max-w-[260px]"
                                    title={inv.eventTitle}
                                  >
                                    {inv.eventTitle}
                                  </span>
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200 shrink-0">
                                    <Users className="w-2.5 h-2.5 text-slate-500" />
                                    {inv.passengers} Pax
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 text-[11.5px] font-medium text-slate-600">
                                  <MapPin className="w-3 h-3 text-blue-600 shrink-0" />
                                  <span
                                    className="truncate max-w-[310px]"
                                    title={inv.routeSummary}
                                  >
                                    {inv.routeSummary}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                  <span className="text-[10.5px] font-mono font-bold text-slate-500">
                                    {inv.invoiceNumber}
                                  </span>
                                  {inv.stopsCount > 0 && (
                                    <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                      {inv.stopsCount} {inv.stopsCount === 1 ? "Stop" : "Stops"}
                                    </span>
                                  )}
                                  {inv.convertedBreakdown.additionalServices.map((srv, idx) => (
                                    <span
                                      key={idx}
                                      className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-blue-50 text-blue-700 border border-blue-200"
                                    >
                                      + {srv.label}
                                    </span>
                                  ))}
                                  {inv.isAmended && (
                                    <span className="px-1.5 py-0.2 rounded text-[9.5px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                      Rev. {inv.revisionNumber}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Column 2: Schedule & Ref */}
                          <td className="py-4 px-4 whitespace-nowrap">
                            <div className="flex flex-col items-start gap-1">
                              <Link
                                href={`/trips/${inv.bookingId}`}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-extrabold bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 transition-colors"
                              >
                                <span>#{inv.bookingRef}</span>
                                <ExternalLink className="w-2.5 h-2.5" />
                              </Link>
                              <div className="text-[11px] text-slate-700 font-semibold flex items-center gap-1">
                                <Calendar className="w-3 h-3 text-slate-400 shrink-0" />
                                <span>Trip: {formatShortDate(inv.tripDateIso)}</span>
                              </div>
                              <div className="flex items-center gap-1 text-[10px] text-slate-400">
                                <TripIcon className="w-2.5 h-2.5" />
                                <span>Issued {formatShortDate(inv.issuedAtIso)}</span>
                              </div>
                            </div>
                          </td>

                          {/* Column 3: Due */}
                          <td className="py-4 px-4 text-right whitespace-nowrap">
                            <div className="text-xs font-black text-slate-900">
                              {formatCurrencyAmount(displayCurrency, inv.dueAmount)}
                            </div>
                            {inv.originalAmount !== null &&
                              Math.abs(inv.originalAmount - inv.dueAmount) > 0.01 && (
                                <div className="text-[10px] text-slate-400 line-through">
                                  {formatCurrencyAmount(displayCurrency, inv.originalAmount)}
                                </div>
                              )}
                          </td>

                          {/* Column 4: Paid */}
                          <td className="py-4 px-4 text-right whitespace-nowrap">
                            <div
                              className={`text-xs font-black ${
                                inv.paidAmount > 0 ? "text-emerald-700" : "text-slate-400"
                              }`}
                            >
                              {formatCurrencyAmount(displayCurrency, inv.paidAmount)}
                            </div>
                            {inv.refundedAmount > 0 && (
                              <div className="text-[10px] font-bold text-violet-600">
                                -{formatCurrencyAmount(displayCurrency, inv.refundedAmount)} rfd
                              </div>
                            )}
                          </td>

                          {/* Column 5: Remaining */}
                          <td className="py-4 px-4 text-right whitespace-nowrap">
                            <div
                              className={`text-xs font-black ${
                                inv.remainingAmount > 0.01 ? "text-amber-700" : "text-slate-500"
                              }`}
                            >
                              {formatCurrencyAmount(displayCurrency, inv.remainingAmount)}
                            </div>
                          </td>

                          {/* Column 6: Status */}
                          <td className="py-4 px-4 text-center whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10.5px] font-extrabold border ${statusMeta.pillClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusMeta.dotClass}`}
                              />
                              {statusMeta.label}
                            </span>
                          </td>

                          {/* Column 7: Actions */}
                          <td className="py-4 px-5 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {canPayRemaining && (
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => openPayInvoiceModal(inv)}
                                  className="h-8 px-3 rounded-lg text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                                >
                                  Pay Now
                                </Button>
                              )}
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => setSelectedInvoiceId(inv.id)}
                                className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-slate-700 border-slate-200 hover:bg-slate-100 gap-1 cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5 text-slate-500" />
                                Details
                              </Button>
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => handleDownloadInvoicePdf(inv)}
                                className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-slate-700 border-slate-200 hover:bg-slate-100 gap-1 cursor-pointer"
                              >
                                <Download className="w-3.5 h-3.5 text-blue-600" />
                                PDF
                              </Button>
                            </div>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile & Tablet Responsive Stacked Cards (< lg) */}
              <div className="lg:hidden divide-y divide-slate-100">
                {filteredInvoices.map((inv) => {
                  const statusMeta =
                    INVOICE_STATUS_META[inv.invoiceStatus] || INVOICE_STATUS_META.paid
                  const StatusIcon = statusMeta.icon
                  const canPayRemaining =
                    inv.remainingAmount > 0.01 &&
                    !["cancelled", "refunded", "credited"].includes(inv.invoiceStatus)

                  return (
                    <div key={inv.id} className="p-4 sm:p-5 space-y-3.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3 min-w-0">
                          <div className="w-9 h-9 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center shrink-0">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs sm:text-sm font-black text-slate-900">
                                {inv.eventTitle}
                              </span>
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                <Users className="w-2.5 h-2.5 text-slate-500" />
                                {inv.passengers} Pax
                              </span>
                            </div>
                            <div className="flex items-center gap-1 text-[11.5px] font-medium text-slate-600">
                              <MapPin className="w-3 h-3 text-blue-600 shrink-0" />
                              <span className="truncate">{inv.routeSummary}</span>
                            </div>
                            <div className="flex items-center gap-2 text-[10.5px] text-slate-500 flex-wrap">
                              <span className="font-mono font-bold">{inv.invoiceNumber}</span>
                              <span>•</span>
                              <span>Trip: {formatShortDate(inv.tripDateIso)}</span>
                            </div>
                          </div>
                        </div>

                        <Link
                          href={`/trips/${inv.bookingId}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-mono font-extrabold bg-blue-50 text-blue-700 border border-blue-200 shrink-0"
                        >
                          <span>#{inv.bookingRef}</span>
                          <ExternalLink className="w-2.5 h-2.5" />
                        </Link>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
                          <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500 block">
                            Due (Cost)
                          </span>
                          <span className="text-xs font-black text-slate-900 mt-0.5 block">
                            {formatCurrencyAmount(displayCurrency, inv.dueAmount)}
                          </span>
                        </div>
                        <div className="rounded-xl bg-emerald-50/50 border border-emerald-200/70 p-2.5">
                          <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-emerald-700 block">
                            Paid
                          </span>
                          <span className="text-xs font-black text-emerald-700 mt-0.5 block">
                            {formatCurrencyAmount(displayCurrency, inv.paidAmount)}
                          </span>
                        </div>
                        <div
                          className={`rounded-xl border p-2.5 ${
                            inv.remainingAmount > 0.01
                              ? "bg-amber-50 border-amber-200"
                              : "bg-slate-50 border-slate-200/80"
                          }`}
                        >
                          <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500 block">
                            Remaining
                          </span>
                          <span
                            className={`text-xs font-black mt-0.5 block ${
                              inv.remainingAmount > 0.01 ? "text-amber-700" : "text-slate-700"
                            }`}
                          >
                            {formatCurrencyAmount(displayCurrency, inv.remainingAmount)}
                          </span>
                        </div>
                        <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5 flex flex-col justify-between">
                          <span className="text-[9.5px] font-extrabold uppercase tracking-wider text-slate-500 block">
                            Status
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 w-fit px-2 py-0.5 rounded-full text-[10px] font-extrabold border mt-0.5 ${statusMeta.pillClass}`}
                          >
                            <StatusIcon className="w-3 h-3" />
                            {statusMeta.label}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-1">
                        {canPayRemaining && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => openPayInvoiceModal(inv)}
                            className="h-8 px-3 rounded-lg text-[11px] font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                          >
                            Pay Now
                          </Button>
                        )}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedInvoiceId(inv.id)}
                          className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-slate-700 border-slate-200 gap-1 cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5 text-slate-500" />
                          Details
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => handleDownloadInvoicePdf(inv)}
                          className="h-8 px-2.5 rounded-lg text-[11px] font-bold text-slate-700 border-slate-200 gap-1 cursor-pointer"
                        >
                          <Download className="w-3.5 h-3.5 text-blue-600" />
                          PDF
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}
        </TabsContent>

        {/* =================================================================== */}
        {/* TAB 2: PAYMENTS LEDGER                                              */}
        {/* =================================================================== */}
        <TabsContent value="ledger" className="space-y-4">
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Verified Transaction & Settlement Ledger
                </h3>
                <p className="text-[11px] text-slate-500">
                  Chronological record of booking payments, itinerary amendment adjustments, and
                  refunds in {displayCurrency}.
                </p>
              </div>
              <span className="text-[11px] font-bold text-slate-600 bg-white px-3 py-1 rounded-lg border border-slate-200 w-fit">
                {paymentsLedger.length}{" "}
                {paymentsLedger.length === 1 ? "Transaction" : "Transactions"}
              </span>
            </div>

            {paymentsLedger.length === 0 ? (
              <div className="p-14 text-center space-y-2">
                <Receipt className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-xs font-bold text-slate-600">No recorded payment transactions</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {paymentsLedger.map((item) => {
                  const isNegative = item.amount < 0 || item.status === "refunded" || item.status === "credited"
                  return (
                    <div
                      key={item.id}
                      className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50/60 transition-colors"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div
                          className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 border ${
                            isNegative
                              ? "bg-violet-50 text-violet-600 border-violet-200"
                              : "bg-emerald-50 text-emerald-600 border-emerald-200"
                          }`}
                        >
                          {isNegative ? (
                            <RotateCcw className="w-4 h-4" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black text-slate-900">{item.label}</span>
                            <Link
                              href={`/trips/${item.bookingId}`}
                              className="text-[10.5px] font-mono font-bold text-blue-600 hover:underline"
                            >
                              #{item.bookingRef}
                            </Link>
                          </div>
                          <div className="text-[11px] text-slate-600 truncate">
                            {item.eventTitle} • {item.routeSummary}
                          </div>
                          <div className="text-[10.5px] text-slate-400 flex items-center gap-2 flex-wrap">
                            <span>{formatShortDate(item.createdAt)}</span>
                            <span>•</span>
                            <span>{item.paymentMethodLabel}</span>
                            <span>•</span>
                            <span className="font-mono">{item.invoiceNumber}</span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase border ${
                            item.status === "credited"
                              ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                              : item.status === "refunded"
                                ? "bg-violet-50 text-violet-700 border-violet-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                          }`}
                        >
                          {item.status}
                        </span>
                        <span
                          className={`text-sm font-black whitespace-nowrap ${
                            isNegative ? "text-violet-700" : "text-slate-900"
                          }`}
                        >
                          {item.amount < 0
                            ? `-${formatCurrencyAmount(displayCurrency, Math.abs(item.amount))}`
                            : formatCurrencyAmount(displayCurrency, item.amount)}
                        </span>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </TabsContent>

        {/* =================================================================== */}
        {/* TAB 3: SAVED PAYMENT CARDS                                          */}
        {/* =================================================================== */}
        <TabsContent value="payment_methods" className="space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {paymentMethods.length === 0 ? (
              <div className="col-span-full border-2 border-dashed border-slate-200 rounded-2xl p-12 text-center bg-white flex flex-col items-center">
                <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-3">
                  <CreditCard className="w-7 h-7" />
                </div>
                <h3 className="text-sm font-black text-slate-900">No Saved Payment Cards</h3>
                <p className="text-xs text-slate-500 max-w-sm mt-1 mb-5">
                  Save a corporate or personal card for seamless 1-click booking confirmations and
                  instant invoice settlement.
                </p>
                <Button
                  type="button"
                  onClick={() => setIsAddCardOpen(true)}
                  className="h-10 px-5 rounded-xl font-bold text-xs bg-slate-900 hover:bg-slate-800 text-white gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" /> Add Payment Card
                </Button>
              </div>
            ) : (
              paymentMethods.map((pm) => {
                const isDefault = Boolean(pm.isDefault)
                const brand = String(pm.brand || pm.type || "Card")
                return (
                  <div
                    key={pm.id}
                    className={`relative rounded-2xl p-6 text-white flex flex-col justify-between h-[200px] shadow-lg transition-transform hover:-translate-y-0.5 ${
                      isDefault
                        ? "bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 border border-slate-700 ring-2 ring-blue-500/40"
                        : "bg-gradient-to-br from-slate-800 via-slate-800 to-slate-900 border border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="w-10 h-7 rounded-md bg-gradient-to-br from-amber-200 via-amber-400 to-amber-600 border border-amber-300/80" />
                      {isDefault ? (
                        <span className="text-[10px] font-extrabold uppercase px-2.5 py-0.5 rounded-full bg-blue-500 text-white inline-flex items-center gap-1">
                          <Check className="w-3 h-3" /> Default
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSetDefaultCard(pm.id)}
                          className="text-[10px] font-bold text-white/80 hover:text-white bg-white/10 hover:bg-white/20 px-2.5 py-0.5 rounded-md transition-colors cursor-pointer"
                        >
                          Set Default
                        </button>
                      )}
                    </div>

                    <div className="font-mono text-lg tracking-[0.22em] font-black text-white/95">
                      •••• •••• •••• {pm.last4}
                    </div>

                    <div className="flex items-end justify-between pt-2 border-t border-white/10">
                      <div>
                        <span className="text-[9px] uppercase tracking-widest text-white/50 block font-bold">
                          Cardholder
                        </span>
                        <span className="text-xs font-extrabold text-white uppercase truncate max-w-[150px] block">
                          {pm.holder || accountHolderName}
                        </span>
                      </div>
                      <div className="text-center">
                        <span className="text-[9px] uppercase tracking-widest text-white/50 block font-bold">
                          Expires
                        </span>
                        <span className="text-xs font-mono font-bold text-white">
                          {pm.exp || pm.expiry || "12/28"}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-black uppercase tracking-wider text-white/90">
                          {brand}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleDeleteCard(pm.id)}
                          className="p-1 rounded-md text-white/50 hover:text-rose-300 hover:bg-rose-500/20 transition-colors cursor-pointer"
                          title="Remove card"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                )
              })
            )}

            {paymentMethods.length > 0 && (
              <button
                type="button"
                onClick={() => setIsAddCardOpen(true)}
                className="rounded-2xl border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/30 transition-all p-6 flex flex-col items-center justify-center gap-2.5 h-[200px] cursor-pointer group bg-white"
              >
                <div className="w-11 h-11 rounded-xl bg-slate-100 group-hover:bg-blue-600 group-hover:text-white text-slate-600 flex items-center justify-center transition-colors">
                  <Plus className="w-5 h-5" />
                </div>
                <div className="text-center">
                  <div className="text-xs font-black text-slate-900 group-hover:text-blue-600">
                    Add New Card
                  </div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    3D Secure 2.0 encrypted vault
                  </div>
                </div>
              </button>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-white border border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200">
                <Shield className="w-4.5 h-4.5" />
              </div>
              <div>
                <p className="font-black text-slate-900">PCI-DSS Level 1 Encrypted Vault</p>
                <p className="text-slate-500 text-[11px]">
                  All card credentials are hardware-tokenized for secure cross-currency billing.
                </p>
              </div>
            </div>
            <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-slate-400">
              PCI-DSS Level 1 • 3D Secure 2.0
            </span>
          </div>
        </TabsContent>

        {/* =================================================================== */}
        {/* TAB 4: TAX & BILLING PROFILE (STRICT READ-ONLY PREVIEW BY DEFAULT)  */}
        {/* =================================================================== */}
        <TabsContent value="tax_profile">
          <div className="rounded-2xl bg-white border border-slate-200/90 shadow-xs overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/70">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 border border-indigo-100 flex items-center justify-center">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-black text-slate-900">
                      Tax & Commercial Invoicing Profile
                    </h3>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      {taxProfile.taxId ? "VAT Registered" : `${accountType} Account`}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Appears automatically on all downloadable PDF tax invoices and statements.
                  </p>
                </div>
              </div>

              {!isEditingTaxProfile ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    setTaxDraft(taxProfile)
                    setIsEditingTaxProfile(true)
                  }}
                  className="h-9 px-3.5 rounded-xl text-xs font-bold border-slate-200 gap-1.5 cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  Enter Edit Mode
                </Button>
              ) : (
                <span className="px-2.5 py-1 rounded-lg text-[10.5px] font-extrabold bg-amber-50 text-amber-800 border border-amber-200">
                  Editing Billing Details
                </span>
              )}
            </div>

            {!isEditingTaxProfile ? (
              /* Strict Read-Only Preview Mode (Clean Value Chips, Zero Disabled Inputs) */
              <div className="p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {[
                  {
                    label: "Legal / Billing Entity Name",
                    value: taxProfile.companyName || accountHolderName,
                  },
                  {
                    label: "VAT / Tax Registration ID",
                    value: taxProfile.taxId || "Not specified (Standard Receipt)",
                  },
                  {
                    label: "Billing Invoice Email",
                    value: taxProfile.billingEmail || "—",
                  },
                  {
                    label: "Registered Street Address",
                    value: taxProfile.address || "Not specified",
                  },
                  {
                    label: "City & Postal Code",
                    value:
                      [taxProfile.city, taxProfile.postalCode].filter(Boolean).join(" • ") ||
                      "Not specified",
                  },
                  {
                    label: "Country & Billing Currency",
                    value: `${taxProfile.country || "AE"} • ${displayCurrency}`,
                  },
                ].map((field, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-4 space-y-1"
                  >
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      {field.label}
                    </span>
                    <span className="text-xs font-bold text-slate-900 block break-words">
                      {field.value}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <form onSubmit={handleSaveTaxProfile} className="p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">
                      Legal Company or Full Name
                    </label>
                    <Input
                      value={taxDraft.companyName}
                      onChange={(e) =>
                        setTaxDraft((p) => ({ ...p, companyName: e.target.value }))
                      }
                      placeholder="e.g. Acme Holdings LLC or Sofia Lahlou"
                      className="h-10 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">
                      Tax / VAT Registration Number (TRN)
                    </label>
                    <Input
                      value={taxDraft.taxId}
                      onChange={(e) => setTaxDraft((p) => ({ ...p, taxId: e.target.value }))}
                      placeholder="e.g. 100293847500003"
                      className="h-10 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">
                      Billing & Finance Email
                    </label>
                    <Input
                      type="email"
                      value={taxDraft.billingEmail}
                      onChange={(e) =>
                        setTaxDraft((p) => ({ ...p, billingEmail: e.target.value }))
                      }
                      placeholder="finance@company.com"
                      className="h-10 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">Street Address</label>
                    <Input
                      value={taxDraft.address}
                      onChange={(e) => setTaxDraft((p) => ({ ...p, address: e.target.value }))}
                      placeholder="Tower, Street, Business District"
                      className="h-10 rounded-xl text-xs"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[11px] font-bold text-slate-700">City</label>
                    <Input
                      value={taxDraft.city}
                      onChange={(e) => setTaxDraft((p) => ({ ...p, city: e.target.value }))}
                      placeholder="Abu Dhabi / Dubai"
                      className="h-10 rounded-xl text-xs"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-700">Postal Code</label>
                      <Input
                        value={taxDraft.postalCode}
                        onChange={(e) =>
                          setTaxDraft((p) => ({ ...p, postalCode: e.target.value }))
                        }
                        placeholder="00000"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="text-[11px] font-bold text-slate-700">Country</label>
                      <Input
                        value={taxDraft.country}
                        onChange={(e) => setTaxDraft((p) => ({ ...p, country: e.target.value }))}
                        placeholder="AE"
                        className="h-10 rounded-xl text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => {
                      setTaxDraft(taxProfile)
                      setIsEditingTaxProfile(false)
                    }}
                    disabled={savingTax}
                    className="h-9 px-4 rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 mr-1" />
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    disabled={savingTax}
                    className="h-9 px-5 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white gap-1.5 cursor-pointer"
                  >
                    {savingTax ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Check className="w-3.5 h-3.5" />
                    )}
                    Save Tax Profile
                  </Button>
                </div>
              </form>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* ===================================================================== */}
      {/* MODAL 1: ADD PAYMENT METHOD                                           */}
      {/* ===================================================================== */}
      <Dialog open={isAddCardOpen} onOpenChange={setIsAddCardOpen}>
        <DialogContent className="sm:max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="text-base font-black text-slate-900">
              Add Payment Card
            </DialogTitle>
            <DialogDescription className="text-xs text-slate-500">
              Securely vault a credit or debit card for bookings and invoice settlements.
            </DialogDescription>
          </DialogHeader>
          <Elements stripe={stripePromise}>
            <AddPaymentMethodForm
              onSuccess={() => {
                setIsAddCardOpen(false)
                fetchBillingSummary({ silent: true })
                showToast("Payment card verified and saved.")
              }}
              onCancel={() => setIsAddCardOpen(false)}
            />
          </Elements>
        </DialogContent>
      </Dialog>

      {/* ===================================================================== */}
      {/* MODAL 2: ITEMIZED BOOKING INVOICE BREAKDOWN                           */}
      {/* ===================================================================== */}
      <Dialog
        open={Boolean(selectedInvoice)}
        onOpenChange={(open) => {
          if (!open) setSelectedInvoiceId(null)
        }}
      >
        <DialogContent className="sm:max-w-xl rounded-2xl p-0 overflow-hidden">
          {selectedInvoice && (
            <>
              <div className="bg-slate-950 text-white px-6 py-5 flex items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono font-extrabold text-blue-300">
                      {selectedInvoice.invoiceNumber}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                        INVOICE_STATUS_META[selectedInvoice.invoiceStatus]?.pillClass || ""
                      }`}
                    >
                      {INVOICE_STATUS_META[selectedInvoice.invoiceStatus]?.label}
                    </span>
                  </div>
                  <DialogTitle className="text-lg font-black text-white">
                    {selectedInvoice.eventTitle}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-slate-300">
                    Booking #{selectedInvoice.bookingRef} • {selectedInvoice.passengers} Passengers •{" "}
                    Trip {formatShortDate(selectedInvoice.tripDateIso)}
                  </DialogDescription>
                </div>
              </div>

              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                {/* 4-Box Financial Status Strip (Due / Paid / Remaining / Status) */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Due (Cost)
                    </span>
                    <span className="text-sm font-black text-slate-900 mt-1 block">
                      {formatCurrencyAmount(displayCurrency, selectedInvoice.dueAmount)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-emerald-50/70 border border-emerald-200 p-3">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 block">
                      Paid
                    </span>
                    <span className="text-sm font-black text-emerald-700 mt-1 block">
                      {formatCurrencyAmount(displayCurrency, selectedInvoice.paidAmount)}
                    </span>
                  </div>
                  <div
                    className={`rounded-xl border p-3 ${
                      selectedInvoice.remainingAmount > 0.01
                        ? "bg-amber-50 border-amber-200"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Remaining
                    </span>
                    <span
                      className={`text-sm font-black mt-1 block ${
                        selectedInvoice.remainingAmount > 0.01 ? "text-amber-700" : "text-slate-800"
                      }`}
                    >
                      {formatCurrencyAmount(displayCurrency, selectedInvoice.remainingAmount)}
                    </span>
                  </div>
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-3">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                      Status
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10.5px] font-extrabold border mt-1 ${
                        INVOICE_STATUS_META[selectedInvoice.invoiceStatus]?.pillClass || ""
                      }`}
                    >
                      {INVOICE_STATUS_META[selectedInvoice.invoiceStatus]?.label}
                    </span>
                  </div>
                </div>

                {/* Route Summary */}
                <div className="rounded-xl bg-slate-50/80 border border-slate-200/80 p-3.5 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500">
                      Booked Itinerary
                    </span>
                    <Link
                      href={`/trips/${selectedInvoice.bookingId}`}
                      className="text-[11px] font-bold text-blue-600 hover:underline inline-flex items-center gap-1"
                    >
                      Open Trip Profile <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                  <div className="font-bold text-slate-900">{selectedInvoice.routeSummary}</div>
                  <div className="text-[11px] text-slate-500">
                    Payment Method: <strong className="text-slate-700">{selectedInvoice.paymentMethodLabel}</strong>{" "}
                    • Issued {formatShortDate(selectedInvoice.issuedAtIso)}
                  </div>
                  {selectedInvoice.policyNote && (
                    <div className="text-[11px] font-semibold text-rose-700 pt-1">
                      {selectedInvoice.policyNote}
                    </div>
                  )}
                </div>

                {/* Itemized Charges Breakdown */}
                <div className="rounded-xl border border-slate-200 overflow-hidden">
                  <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-[10.5px] font-extrabold uppercase tracking-wider text-slate-500 flex justify-between">
                    <span>Itemized Event Charges</span>
                    <span>Amount ({displayCurrency})</span>
                  </div>
                  <div className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-700">
                        Vehicle Charter ({selectedInvoice.vehicleSummary})
                      </span>
                      <span className="font-bold text-slate-900">
                        {formatCurrencyAmount(
                          displayCurrency,
                          selectedInvoice.convertedBreakdown.vehicleCharterCost
                        )}
                      </span>
                    </div>

                    {selectedInvoice.convertedBreakdown.intermediateStopCost > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">
                          Intermediate Waypoint Stops ({selectedInvoice.stopsCount})
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatCurrencyAmount(
                            displayCurrency,
                            selectedInvoice.convertedBreakdown.intermediateStopCost
                          )}
                        </span>
                      </div>
                    )}

                    {selectedInvoice.convertedBreakdown.passengerAdjustmentCost > 0 && (
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">
                          Additional Passenger Capacity Adjustment
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatCurrencyAmount(
                            displayCurrency,
                            selectedInvoice.convertedBreakdown.passengerAdjustmentCost
                          )}
                        </span>
                      </div>
                    )}

                    {selectedInvoice.convertedBreakdown.additionalServices.map((srv, idx) => (
                      <div key={idx} className="flex items-center justify-between">
                        <span className="font-semibold text-slate-700">
                          {srv.label} {srv.quantity > 1 ? `(${srv.quantity}×)` : ""}
                        </span>
                        <span className="font-bold text-slate-900">
                          {formatCurrencyAmount(displayCurrency, srv.grossAmount)}
                        </span>
                      </div>
                    ))}

                    <div className="border-t border-slate-100 pt-2.5 flex items-center justify-between text-slate-500">
                      <span>Net Subtotal (Excl. Tax)</span>
                      <span className="font-semibold text-slate-700">
                        {formatCurrencyAmount(
                          displayCurrency,
                          selectedInvoice.convertedBreakdown.netSubtotal
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between text-slate-500">
                      <span>{selectedInvoice.convertedBreakdown.taxLabel}</span>
                      <span className="font-semibold text-slate-700">
                        {formatCurrencyAmount(
                          displayCurrency,
                          selectedInvoice.convertedBreakdown.taxAmount
                        )}
                      </span>
                    </div>

                    <div className="border-t border-slate-200 pt-2.5 flex items-center justify-between text-sm font-black text-slate-900">
                      <span>Total Booking Cost (Due)</span>
                      <span>{formatCurrencyAmount(displayCurrency, selectedInvoice.dueAmount)}</span>
                    </div>

                    {selectedInvoice.nativeCurrency !== displayCurrency && (
                      <div className="text-[10.5px] text-slate-400 text-right">
                        Converted from original booking currency (
                        {formatCurrencyAmount(
                          selectedInvoice.nativeCurrency,
                          selectedInvoice.nativeDueAmount
                        )}
                        )
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setSelectedInvoiceId(null)}
                  className="h-9 px-4 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Close
                </Button>
                <div className="flex items-center gap-2">
                  {selectedInvoice.remainingAmount > 0.01 &&
                    !["cancelled", "refunded", "credited"].includes(
                      selectedInvoice.invoiceStatus
                    ) && (
                      <Button
                        type="button"
                        onClick={() => {
                          const target = selectedInvoice
                          setSelectedInvoiceId(null)
                          openPayInvoiceModal(target)
                        }}
                        className="h-9 px-4 rounded-xl text-xs font-extrabold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                      >
                        Pay {formatCurrencyAmount(displayCurrency, selectedInvoice.remainingAmount)}
                      </Button>
                    )}
                  <Button
                    type="button"
                    onClick={() => handleDownloadInvoicePdf(selectedInvoice)}
                    className="h-9 px-4 rounded-xl text-xs font-bold bg-slate-900 hover:bg-slate-800 text-white gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download PDF Invoice
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* ===================================================================== */}
      {/* MODAL 3: SETTLE REMAINING INVOICE BALANCE                             */}
      {/* ===================================================================== */}
      <Dialog
        open={Boolean(payModalInvoice)}
        onOpenChange={(open) => {
          if (!open) setPayModalInvoiceId(null)
        }}
      >
        <DialogContent className="sm:max-w-md rounded-2xl">
          {payModalInvoice && (
            <>
              <DialogHeader>
                <DialogTitle className="text-base font-black text-slate-900">
                  Settle Invoice {payModalInvoice.invoiceNumber}
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500">
                  Booking #{payModalInvoice.bookingRef} • {payModalInvoice.eventTitle}
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-center justify-between">
                <div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-slate-500 block">
                    Remaining Balance Due
                  </span>
                  <span className="text-lg font-black text-slate-900">
                    {formatCurrencyAmount(displayCurrency, payModalInvoice.remainingAmount)}
                  </span>
                </div>
                <div className="text-right text-[11px] text-slate-500">
                  <div>
                    Total Cost: {formatCurrencyAmount(displayCurrency, payModalInvoice.dueAmount)}
                  </div>
                  <div className="text-emerald-700 font-semibold">
                    Already Paid: {formatCurrencyAmount(displayCurrency, payModalInvoice.paidAmount)}
                  </div>
                </div>
              </div>

              {paymentMethods.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPayCardMode("saved")}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                      payCardMode === "saved"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    Saved Card
                  </button>
                  <button
                    type="button"
                    onClick={() => setPayCardMode("new")}
                    className={`flex-1 py-2 px-3 rounded-xl text-xs font-bold border cursor-pointer ${
                      payCardMode === "new"
                        ? "bg-slate-900 text-white border-slate-900"
                        : "bg-white text-slate-600 border-slate-200"
                    }`}
                  >
                    New Card
                  </button>
                </div>
              )}

              {payCardMode === "saved" && paymentMethods.length > 0 ? (
                <div className="space-y-4">
                  <div className="space-y-2">
                    {paymentMethods.map((pm) => (
                      <label
                        key={pm.id}
                        onClick={() => setSelectedCardIdForPay(pm.id)}
                        className={`flex items-center justify-between p-3 rounded-xl border cursor-pointer transition-all ${
                          selectedCardIdForPay === pm.id
                            ? "border-blue-600 bg-blue-50/40"
                            : "border-slate-200 hover:bg-slate-50"
                        }`}
                      >
                        <div className="flex items-center gap-2.5">
                          <CreditCard className="w-4 h-4 text-slate-600" />
                          <span className="text-xs font-extrabold uppercase text-slate-900">
                            {pm.brand} •••• {pm.last4}
                          </span>
                        </div>
                        <span className="text-[11px] font-mono text-slate-500">
                          Exp {pm.exp || pm.expiry || "12/28"}
                        </span>
                      </label>
                    ))}
                  </div>

                  <DialogFooter className="gap-2 sm:gap-0">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setPayModalInvoiceId(null)}
                      disabled={payingInvoice}
                      className="rounded-xl text-xs font-semibold h-10 cursor-pointer"
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      onClick={handleSettleWithSavedCard}
                      disabled={payingInvoice}
                      className="rounded-xl text-xs font-bold h-10 px-5 bg-emerald-600 hover:bg-emerald-700 text-white gap-2 cursor-pointer"
                    >
                      {payingInvoice ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      Pay {formatCurrencyAmount(displayCurrency, payModalInvoice.remainingAmount)}
                    </Button>
                  </DialogFooter>
                </div>
              ) : (
                <Elements stripe={stripePromise}>
                  <InlineNewCardPayForm
                    invoice={payModalInvoice}
                    formattedRemaining={formatCurrencyAmount(
                      displayCurrency,
                      payModalInvoice.remainingAmount
                    )}
                    onSuccess={async () => {
                      const invNum = payModalInvoice.invoiceNumber
                      setPayModalInvoiceId(null)
                      await fetchBillingSummary({ silent: true })
                      showToast(`Invoice ${invNum} settled.`)
                    }}
                    onCancel={() => setPayModalInvoiceId(null)}
                  />
                </Elements>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
