"use client"
import { LiveMapWrapper } from "@/components/map/live-map-wrapper"
import { resolveBookingLifecycleState } from "@/lib/schedule-utils"
import { computeOptionPricingBreakdown } from "@/lib/additional-services-pricing"
import {
   convertCurrencyAmount,
   getCachedAccountPreferredCurrency,
   getCurrencyDisplaySymbol,
   normalizePreferredCurrencyCode,
} from "@/lib/currency-preferences"
import { useParams, useRouter, useSearchParams } from "next/navigation"
import { useState, useRef } from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Badge } from "@/components/ui/badge"
import { Input } from "@/components/ui/input"
import {
   ChevronLeft,
   ChevronRight,
   Calendar,
   FileText,
   CheckCircle2,
   ShieldCheck,
   CreditCard,
   Activity,
   Users,
   Bus,
   MessageSquare,
   Download,
   Map as MapIcon,
   ArrowLeftRight,
   MapPin,
   UserCircle2,
   Navigation,
   Sparkles,
   Search,
   Send,
   History,
   Fuel,
   Wrench,
   Coins,
   Timer,
   Percent,
   Banknote,
   BadgeDollarSign,
   CarFront,
   MoreHorizontal,
   Trash2,
   Plus,
   Star,
   Loader2,
   MessageCircle,
   X,
   Clock,
   AlertTriangle,
   Copy,
   Check,
   Share2,
   Printer,
   ExternalLink,
   ArrowUpRight,
   ArrowRight,
   CheckCircle,
   PhoneCall,
   Pencil
} from "lucide-react"

import { createClient } from "@/lib/supabase/client"
import { useClientRealtime } from "@/lib/realtime-client"
import { resolveTripSchedule, formatSmartWaitDuration } from "@/lib/schedule-utils"
import { TripLiveChatPanel } from "@/components/chat/TripLiveChatPanel"
import { EditUpcomingTripDialog } from "@/components/trips/edit-upcoming-trip-dialog"
import { ClientTripReviewCard } from "@/components/trips/client-trip-review-card"
import { decodeClientResourceId } from "@/lib/security/url-taxonomy"
import {
   CLIENT_CANCELLATION_REASONS,
   resolveClientCancellationSubmission,
   extractBookingCancellationReason,
} from "@/lib/cancellation-reasons"

import {
   DropdownMenu,
   DropdownMenuContent,
   DropdownMenuItem,
   DropdownMenuSeparator,
   DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"



import dynamic from "next/dynamic"
import { useEffect } from "react"
import { SecureContact } from "@/components/common/secure-contact"
import {
   computeTripItineraryComparison,
   formatMinutesHuman,
   formatVarianceDelta,
   type VarianceTone,
} from "@/lib/itinerary-comparison"
import {
   normalizeAssignedDriver,
   normalizeAssignedVehicle,
   type AssignedDriverInfo,
   type AssignedVehicleInfo,
} from "@/lib/assigned-fleet-info"

function getVarianceBadgeClasses(tone: VarianceTone): string {
   switch (tone) {
      case "emerald":
         return "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800"
      case "amber":
         return "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800"
      case "rose":
         return "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800"
      case "sky":
         return "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-400 dark:border-sky-800"
      default:
         return "bg-slate-100 text-slate-600 border-slate-200 dark:bg-slate-800/60 dark:text-slate-300 dark:border-slate-700"
   }
}

const CountdownTimer = ({
   targetDate,
   status,
   adherenceLabel,
   adherenceTone,
}: {
   targetDate: string
   status?: string
   adherenceLabel?: string
   adherenceTone?: VarianceTone
}) => {
   const [timeLeft, setTimeLeft] = useState<{ d: number, h: number, m: number, s: number, isLate: boolean } | null>(null);
   const [isClient, setIsClient] = useState(false);

   const normStatus = String(status || "confirmed").toLowerCase();
   const isTerminalCancelled = normStatus === "cancelled" || normStatus === "canceled";
   const isNoShow = normStatus === "no_show";
   const isStartedOrDone =
      normStatus === "completed" ||
      ["in_progress", "active", "started", "en_route", "arrived", "delayed", "on_hold"].includes(normStatus);

   useEffect(() => {
      setIsClient(true);
      if (isTerminalCancelled || isNoShow || isStartedOrDone) return;
      const calculateTimeLeft = () => {
         const difference = new Date(targetDate).getTime() - new Date().getTime();
         const absDiff = Math.abs(difference);

         setTimeLeft({
            d: Math.floor(absDiff / (1000 * 60 * 60 * 24)),
            h: Math.floor((absDiff / (1000 * 60 * 60)) % 24),
            m: Math.floor((absDiff / 1000 / 60) % 60),
            s: Math.floor((absDiff / 1000) % 60),
            isLate: difference < 0
         });
      };

      calculateTimeLeft();
      const timer = setInterval(calculateTimeLeft, 1000);
      return () => clearInterval(timer);
   }, [targetDate, isTerminalCancelled, isNoShow, isStartedOrDone]);

   if (isTerminalCancelled) {
      return (
         <span className="inline-flex items-center gap-1.5 font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full border border-rose-200 text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
            <span>Reservation Cancelled</span>
         </span>
      );
   }

   if (isNoShow) {
      return (
         <span className="inline-flex items-center gap-1.5 font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full border border-amber-200 text-[11px]">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
            <span>Passenger No-Show Recorded</span>
         </span>
      );
   }

   if (isStartedOrDone) {
      const tone = adherenceTone || (normStatus === "completed" ? "emerald" : "sky");
      const dotClass =
         tone === "emerald"
            ? "bg-emerald-500"
            : tone === "amber"
               ? "bg-amber-500"
               : tone === "rose"
                  ? "bg-rose-500"
                  : tone === "sky"
                     ? "bg-sky-500"
                     : "bg-slate-400";
      return (
         <span className={`inline-flex items-center gap-1.5 font-bold px-2.5 py-1 rounded-full border text-[11px] shadow-2xs ${getVarianceBadgeClasses(tone)}`}>
            <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass} ${normStatus !== "completed" ? "animate-pulse" : ""}`} />
            <span>{adherenceLabel || (normStatus === "completed" ? "Service Completed" : "Trip In Progress")}</span>
         </span>
      );
   }

   if (!isClient || !timeLeft) return <span className="opacity-0">Loading...</span>;

   if (timeLeft.isLate) {
      return (
         <span className="inline-flex items-center gap-1.5 font-medium text-amber-700 bg-amber-50/80 px-2.5 py-1 rounded-full border border-amber-200/80 text-[11px] shadow-2xs">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse" />
            <span>Scheduled pickup elapsed</span>
            <span className="font-mono text-amber-600/90 font-semibold">
               ({timeLeft.d > 0 ? `${timeLeft.d}d ` : ''}{timeLeft.h}h {timeLeft.m}m ago)
            </span>
         </span>
      );
   }

   return (
      <span className="font-mono font-bold text-blue-600 bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 tracking-tight text-[11px]">
         Starts in: {timeLeft.d > 0 && `${timeLeft.d}d `}
         {timeLeft.h.toString().padStart(2, '0')}h : {timeLeft.m.toString().padStart(2, '0')}m : {timeLeft.s.toString().padStart(2, '0')}s
      </span>
   );
};

export default function BookingDetailsProfile() {
   const params = useParams()
   const router = useRouter()
   const searchParams = useSearchParams()

   const decodedId = decodeClientResourceId(params.id as string) || (params.id as string)
   const supabase = createClient()

   const [booking, setBooking] = useState<any>(null)
   const [isLoading, setIsLoading] = useState(true)
   const [activeDayIdx, setActiveDayIdx] = useState(0)

   const [activeTab, setActiveTab] = useState("overview")
   const [chatInput, setChatInput] = useState("")
   const [activeChannel, setActiveChannel] = useState<"secure" | "telegram" | "sms">("secure")
   const [isInvestigationMode, setIsInvestigationMode] = useState(false)
   const [signatureOpen, setSignatureOpen] = useState(false)
   const [contractStatus, setContractStatus] = useState<"pending" | "signed">("pending")
   const [bookingStatus, setBookingStatus] = useState("confirmed") // Using state for testing logic
   const [isMissed, setIsMissed] = useState(false)

   useEffect(() => {
      if (!booking?.schedule?.start) return;
      const checkMissed = () => {
         const late = new Date(booking.schedule.start).getTime() < new Date().getTime();
         setIsMissed(late && ['draft', 'confirmed', 'pending'].includes(bookingStatus));
      };
      checkMissed();
      const interval = setInterval(checkMissed, 1000);
      return () => clearInterval(interval);
   }, [booking?.schedule?.start, bookingStatus]);

   useEffect(() => {
      if (bookingStatus !== "completed" || typeof window === "undefined") return;
      if (
         window.location.hash === "#trip-review" ||
         searchParams?.get("tab") === "reviews"
      ) {
         setActiveTab("reviews");
      }
   }, [bookingStatus, searchParams]);

   const [assetAction, setAssetAction] = useState<{ type: "add" | "replace", resourceType: "vehicle" | "driver" } | null>(null)
   const [copiedRef, setCopiedRef] = useState(false);
   const [copiedLink, setCopiedLink] = useState(false);

   const handleCopyRef = () => {
      if (!booking?.ref) return;
      navigator.clipboard.writeText(booking.ref);
      setCopiedRef(true);
      setTimeout(() => setCopiedRef(false), 2000);
   };

   const handleShareTrip = () => {
      if (typeof window !== "undefined") {
         navigator.clipboard.writeText(window.location.href);
         setCopiedLink(true);
         setTimeout(() => setCopiedLink(false), 2000);
      }
   };
   const [isAssetSheetOpen, setIsAssetSheetOpen] = useState(false)
   const [secondaryVehicles, setSecondaryVehicles] = useState<any[]>([])
   const [secondaryDrivers, setSecondaryDrivers] = useState<any[]>([])
   const [showAddWarning, setShowAddWarning] = useState<{ resourceType: "vehicle" | "driver" } | null>(null)
   const [availableVehicles, setAvailableVehicles] = useState<any[]>([])
   const [availableDrivers, setAvailableDrivers] = useState<any[]>([])
   const [primaryVehicle, setPrimaryVehicle] = useState<any>(null)
   const [primaryDriver, setPrimaryDriver] = useState<any>(null)

   const handleAddClick = (resourceType: "vehicle" | "driver") => {
      setShowAddWarning({ resourceType })
   }

   const confirmAdd = () => {
      if (showAddWarning) {
         setAssetAction({ type: "add", resourceType: showAddWarning.resourceType })
         setIsAssetSheetOpen(true)
         setShowAddWarning(null)
      }
   }

   const openAssetSheet = (type: "add" | "replace", resourceType: "vehicle" | "driver") => {
      setAssetAction({ type, resourceType })
      setIsAssetSheetOpen(true)
   }

   const handleAssetSelect = async (item: any) => {
      const actionText = assetAction?.type === "replace" ? "Replaced" : "Added"
      const resourceText = assetAction?.resourceType === "vehicle" ? "Vehicle" : "Driver"

      let detailedInfo = ""
      const detailedVehicleLabel = (v: any) => {
         const norm = normalizeAssignedVehicle(v)
         return norm ? norm.compactSummary : `${v?.name || `${v?.make || ''} ${v?.model || ''}`.trim()} (Plate: ${v?.license_plate || 'N/A'})`
      }
      const detailedDriverLabel = (d: any) => {
         const norm = normalizeAssignedDriver(d)
         return norm ? norm.fullName : `${d?.first_name || ''} ${d?.last_name || ''}`.trim()
      }

      if (assetAction?.resourceType === "vehicle") {
         detailedInfo = detailedVehicleLabel(item)
         const normItem = normalizeAssignedVehicle(item) || item
         if (assetAction?.type === "add") {
            setSecondaryVehicles([...secondaryVehicles, normItem])
         } else {
            setPrimaryVehicle(normItem)
         }
      } else {
         detailedInfo = detailedDriverLabel(item)
         const normItem = normalizeAssignedDriver(item) || item
         if (assetAction?.type === "add") {
            setSecondaryDrivers([...secondaryDrivers, normItem])
         } else {
            setPrimaryDriver(normItem)
         }
      }


      fetchBooking();
      setIsAssetSheetOpen(false)
   }

   const unassignSecondary = async (type: "vehicle" | "driver", index: number, item: any) => {
      if (type === "vehicle") {
         const newArray = [...secondaryVehicles];
         newArray.splice(index, 1);
         setSecondaryVehicles(newArray);
      } else {
         const newArray = [...secondaryDrivers];
         newArray.splice(index, 1);
         setSecondaryDrivers(newArray);
      }


      fetchBooking();
   }

   const [isChatOpen, setIsChatOpen] = useState(false);
   const [hasUnread, setHasUnread] = useState(false);
   const [voipTriggerCount, setVoipTriggerCount] = useState(0);
   const [isEditTripOpen, setIsEditTripOpen] = useState(false);
   const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
   const [isCancellingTrip, setIsCancellingTrip] = useState(false);
   const [selectedCancelReasonCode, setSelectedCancelReasonCode] = useState<string>("");
   const [customCancelReasonText, setCustomCancelReasonText] = useState<string>("");
   const [cancelPolicyPreview, setCancelPolicyPreview] = useState<any | null>(null);
   const [isLoadingCancelPreview, setIsLoadingCancelPreview] = useState(false);
   const [cancelErrorMsg, setCancelErrorMsg] = useState<string | null>(null);
   const [policySettlement, setPolicySettlement] = useState<any | null>(null);
   const [modificationHistory, setModificationHistory] = useState<any[]>([]);
   const [operatorChangeRequests, setOperatorChangeRequests] = useState<any[]>([]);
   const [decidingReqId, setDecidingReqId] = useState<string | null>(null);
   const [decisionNotes, setDecisionNotes] = useState<Record<string, string>>({});
   const autoEditHandledRef = useRef(false);

   const handleDecideOperatorChange = async (requestId: string, decision: "accept" | "reject") => {
      if (!booking?.id || decidingReqId) return;
      setDecidingReqId(requestId);
      try {
         const { data: { session } } = await supabase.auth.getSession();
         const headers: Record<string, string> = { "Content-Type": "application/json" };
         if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
         const res = await fetch(`/api/trips/${encodeURIComponent(booking.id)}/operator-changes`, {
            method: "POST",
            credentials: "include",
            headers,
            body: JSON.stringify({
               requestId,
               decision,
               note: decisionNotes[requestId] || "",
            }),
         });
         if (res.ok) {
            await fetchBooking();
         }
      } catch { } finally {
         setDecidingReqId(null);
      }
   };

   const isCancelledTrip = bookingStatus === "cancelled" || bookingStatus === "canceled";
   const isCompletedTrip = bookingStatus === "completed";
   const isActiveInMotion = ["en_route", "arrived", "in_progress", "delayed", "on_hold"].includes(bookingStatus);
   const isMissedOrNoShow =
      !isCompletedTrip && !isCancelledTrip && !isActiveInMotion && (isMissed || bookingStatus === "no_show");
   const isEligibleForUpdates =
      !isCompletedTrip && !isCancelledTrip && !isActiveInMotion && !isMissedOrNoShow;

   useEffect(() => {
      if (!booking?.id) return;
      let active = true;
      (async () => {
         if (isCancelModalOpen) setIsLoadingCancelPreview(true);
         try {
            const { data: { session } } = await supabase.auth.getSession();
            const headers: Record<string, string> = {};
            if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
            const res = await fetch(`/api/trips/${encodeURIComponent(booking.id)}/policy-preview`, {
               credentials: "include",
               headers,
            });
            if (res.ok && active) {
               const json = await res.json();
               setCancelPolicyPreview(json?.cancellationPreview || null);
               if (json?.existingSettlement) setPolicySettlement(json.existingSettlement);
            }
         } catch { } finally {
            if (active) setIsLoadingCancelPreview(false);
         }
      })();
      return () => { active = false; };
   }, [booking?.id, isCancelModalOpen, bookingStatus]);

   const handleConfirmCancelTrip = async () => {
      if (!booking?.id || isCancellingTrip) return;
      const reasonValidation = resolveClientCancellationSubmission(
         selectedCancelReasonCode,
         customCancelReasonText
      );
      if (!reasonValidation.valid) {
         setCancelErrorMsg(reasonValidation.error || "Please select a cancellation reason.");
         return;
      }
      setIsCancellingTrip(true);
      setCancelErrorMsg(null);
      try {
         const { data: { session } } = await supabase.auth.getSession();
         const headers: Record<string, string> = { "Content-Type": "application/json" };
         if (session?.access_token) headers["Authorization"] = `Bearer ${session.access_token}`;
         const res = await fetch("/api/client-records", {
            method: "PATCH",
            credentials: "include",
            headers,
            body: JSON.stringify({
               bookingId: booking.id,
               bookingRef: booking.ref,
               action: "cancel",
               reasonCode: reasonValidation.reasonCode,
               reasonLabel: reasonValidation.reasonLabel,
               customReason: reasonValidation.customReason,
               reason: reasonValidation.finalReason,
            }),
         });
         const payload = await res.json().catch(() => ({}));
         if (res.ok) {
            if (payload?.settlement) setPolicySettlement(payload.settlement);
            setBookingStatus("cancelled");
            setIsCancelModalOpen(false);
            setSelectedCancelReasonCode("");
            setCustomCancelReasonText("");
            fetchBooking();
         } else {
            setCancelErrorMsg(payload?.error || "Unable to cancel trip under current policy window.");
         }
      } catch { } finally {
         setIsCancellingTrip(false);
      }
   };

   const handleContextResolved = ({
      currentUser,
      tripContext,
      unreadCount,
   }: {
      currentUser: any;
      tripContext: any;
      unreadCount: number;
   }) => {
      setHasUnread(unreadCount > 0);
      setBooking((prev: any) => {
         if (!prev) return prev;
         const nextName =
            prev.customerName && prev.customerName !== "Guest User" && prev.customerName !== "Client Principal"
               ? prev.customerName
               : currentUser?.name || prev.customerName;
         const nextCompany =
            prev.company && prev.company !== "Individual Booking"
               ? prev.company
               : currentUser?.company || prev.company;
         const nextEmail =
            prev.contact?.email && prev.contact.email !== "Not provided"
               ? prev.contact.email
               : currentUser?.email || "Not provided";
         const nextPhone =
            prev.contact?.phone && prev.contact.phone !== "Not provided"
               ? prev.contact.phone
               : currentUser?.phone || "Not provided";
         const nextOp = prev.operatorName || tripContext?.operatorName || null;
         const nextCountry = tripContext?.country || prev.countryName || "United Arab Emirates";
         const nextRegion = tripContext?.region || prev.regionName || "Abu Dhabi";
         if (
            prev.customerName === nextName &&
            prev.company === nextCompany &&
            prev.contact?.email === nextEmail &&
            prev.contact?.phone === nextPhone &&
            prev.operatorName === nextOp &&
            prev.countryName === nextCountry &&
            prev.regionName === nextRegion
         ) {
            return prev;
         }
         return {
            ...prev,
            customerName: nextName,
            company: nextCompany,
            operatorName: nextOp,
            countryName: nextCountry,
            regionName: nextRegion,
            contact: {
               ...prev.contact,
               email: nextEmail,
               phone: nextPhone,
            },
         };
      });
   };

   const fetchBooking = async () => {
      if (!decodedId) {
         setIsLoading(false)
         return
      }
      let data: any = null
      try {
         const isUuid = /^[0-9a-f-]{36}$/i.test(decodedId)
         const urlRefParam = (searchParams?.get('ref') || (!isUuid ? decodedId : '') || '').trim().toUpperCase()
         const savedQuoteRefs = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('transhola_recent_quote_refs') || '[]') : []
         const savedBookRefs: string[] = typeof window !== 'undefined' ? JSON.parse(localStorage.getItem('transhola_recent_booking_refs') || '[]') : []
         if (urlRefParam && !savedBookRefs.includes(urlRefParam)) {
            savedBookRefs.unshift(urlRefParam)
            if (typeof window !== 'undefined') {
               try {
                  localStorage.setItem('transhola_recent_booking_refs', JSON.stringify(savedBookRefs.slice(0, 15)))
               } catch { }
            }
         }
         const allRefs = [...savedBookRefs, ...savedQuoteRefs].join(',')
         const queryUrl = isUuid
            ? `/api/client-records?id=${encodeURIComponent(decodedId)}${allRefs ? `&refs=${encodeURIComponent(allRefs)}` : ''}`
            : `/api/client-records?lookupRef=${encodeURIComponent(decodedId)}`
         const apiRes = await fetch(queryUrl, { credentials: 'include', cache: 'no-store' })
         if (apiRes.ok) {
            const json = await apiRes.json().catch(() => null)
            if (json?.found && json?.record) {
               data = json.record
            }
         }
      } catch { }

      if (!data) {
         const direct = await supabase
            .from('bookings')
            .select('*')
            .eq('id', decodedId)
            .maybeSingle();
         data = direct.data
      }

      if (data) {
         let fallbackName = "Client Principal";
         let fallbackEmail = "Not provided";
         let fallbackPhone = "Not provided";
         let fallbackCompany = "Individual Account";
         try {
            const meRes = await fetch('/api/auth/me', { credentials: 'include', cache: 'no-store' });
            if (meRes.ok) {
               const meJson = await meRes.json();
               if (meJson?.authenticated && meJson?.profile) {
                  fallbackName = meJson.profile.full_name || meJson.user?.email?.split('@')[0] || fallbackName;
                  fallbackEmail = meJson.profile.email || meJson.user?.email || fallbackEmail;
                  fallbackPhone = meJson.profile.phone || meJson.profile.phone_number || fallbackPhone;
                  fallbackCompany =
                     meJson.profile.preferences?.companyName ||
                     (meJson.profile.preferences?.clientType === 'Corporate'
                        ? `${fallbackName} Corporate Account`
                        : fallbackCompany);
               }
            }
         } catch { }

         const details = (data.booking_details as any) || {};
         const resolvedCountryCode = String(data.country_code || details.countryCode || 'AE').toUpperCase();
         const locText = `${data.pickup_location || ''} ${data.dropoff_location || ''}`.toLowerCase();
         const resolvedCountryName =
            resolvedCountryCode === 'AE' || locText.includes('emirates') || locText.includes('abu dhabi') || locText.includes('dubai')
               ? 'United Arab Emirates'
               : resolvedCountryCode === 'MA'
                  ? 'Morocco'
                  : resolvedCountryCode === 'US'
                     ? 'United States'
                     : resolvedCountryCode === 'SA'
                        ? 'Saudi Arabia'
                        : 'Spain';
         const resolvedRegionName =
            resolvedCountryName === 'United Arab Emirates'
               ? (locText.includes('abu dhabi') || locText.includes('auh') || locText.includes('reem') || locText.includes('yas') ? 'Abu Dhabi' : 'Dubai')
               : resolvedCountryName;

         setBooking({
            id: data.id,
            ref: (() => {
               let r = data.booking_ref || details.ref || `T-${data.id.substring(0, 6).toUpperCase()}`;
               if (r.length > 20) {
                  const pureId = r.replace(/^(BK-|T-)/, '');
                  return `T-${pureId.substring(0, 6).toUpperCase()}`;
               } else if (r.startsWith('BK-')) {
                  return `T-${r.substring(3)}`;
               }
               return r;
            })(),
            status: data.status,
            customerName: details.contact?.firstName ? `${details.contact.firstName} ${details.contact.lastName || ''}`.trim() : fallbackName,
            ...(() => {
               const nativeCurr = normalizePreferredCurrencyCode(
                  details.currency || (data.currency || (resolvedCountryCode === 'AE' ? 'AED' : 'EUR')),
                  'AED'
               );
               const preferredAcctCurr = getCachedAccountPreferredCurrency();
               const displayCurr = preferredAcctCurr
                  ? normalizePreferredCurrencyCode(preferredAcctCurr, nativeCurr)
                  : nativeCurr;
               const conv = (amt: number) =>
                  displayCurr !== nativeCurr
                     ? convertCurrencyAmount(amt, nativeCurr, displayCurr)
                     : Math.round(Number(amt || 0) * 100) / 100;

               const bd = computeOptionPricingBreakdown(
                  details.option || {
                     currency: nativeCurr,
                     price: Number(data.total_price ?? data.price ?? 0),
                     vehicleBasePrice: details.vehicleBasePrice ?? details.pricingBreakdown?.vehicleGrossCost,
                  },
                  details.selectedAmenities || data.amenities || [],
                  {
                     countryCode: resolvedCountryCode,
                     currency: nativeCurr,
                     daysCount: Array.isArray(details.multiDayStore) ? details.multiDayStore.length : 1,
                  }
               );
               const rawDbPrice = Number(data.total_price ?? data.price ?? 0);
               const effPriceNative =
                  bd.additionalServices.length > 0 && bd.finalGrossTotal > rawDbPrice
                     ? bd.finalGrossTotal
                     : rawDbPrice || bd.finalGrossTotal;
               const modHist = Array.isArray(details.modificationHistory) ? details.modificationHistory : [];
               const origBookingAmtNative = (() => {
                  const explicitOrig = Number(details.originalBookingAmount || 0);
                  if (explicitOrig > 0) return Math.round(explicitOrig * 100) / 100;
                  if (modHist.length > 0) {
                     const earliest = modHist[modHist.length - 1];
                     const earliestPrev = Number(earliest?.previousTotal || 0);
                     if (earliestPrev > 0) return Math.round(earliestPrev * 100) / 100;
                  }
                  const optOrig = Number(details.option?.originalPrice || 0);
                  if (optOrig > 0 && modHist.length > 0) return Math.round(optOrig * 100) / 100;
                  return effPriceNative;
               })();
               const stopChargeNative = Number(
                  details.intermediateStopChargeGross ??
                  details.option?.intermediateStopChargeGross ??
                  modHist[0]?.intermediateStopChargeGross ??
                  0
               );
               const paxChargeNative = Number(
                  details.passengerChargeGross ??
                  details.option?.passengerChargeGross ??
                  modHist[0]?.passengerChargeGross ??
                  0
               );
               const baseVehCharterNative = Math.max(
                  0,
                  Math.round((Number(bd.vehicleGrossCost || effPriceNative) - stopChargeNative) * 100) / 100
               );
               const convertedAdditionalServices = Array.isArray(bd.additionalServices)
                  ? bd.additionalServices.map((svc: any) => ({
                     ...svc,
                     unitGrossAmount: conv(Number(svc.unitGrossAmount || 0)),
                     grossAmount: conv(Number(svc.grossAmount || 0)),
                     netAmount: conv(Number(svc.netAmount || 0)),
                     taxAmount: conv(Number(svc.taxAmount || 0)),
                  }))
                  : [];
               const convertedLedger = Array.isArray(details.paymentLedger)
                  ? details.paymentLedger.map((item: any) => {
                     const itemSrcCurr = normalizePreferredCurrencyCode(item?.currency || nativeCurr, nativeCurr);
                     return {
                        ...item,
                        amount:
                           itemSrcCurr !== displayCurr
                              ? convertCurrencyAmount(Number(item?.amount || 0), itemSrcCurr, displayCurr)
                              : Number(item?.amount || 0),
                        currency: displayCurr,
                     };
                  })
                  : [];
               return {
                  price: conv(effPriceNative),
                  originalBookingAmount: conv(origBookingAmtNative),
                  baseVehicleCharterCost: conv(baseVehCharterNative),
                  intermediateStopCharge: conv(stopChargeNative),
                  passengerUpgradeCharge: conv(paxChargeNative),
                  vehicleCost: conv(Number(bd.vehicleGrossCost || effPriceNative)),
                  additionalServices: convertedAdditionalServices,
                  paymentLedger: convertedLedger,
                  currency: displayCurr,
                  nativeCurrency: nativeCurr,
                  currencySymbol: getCurrencyDisplaySymbol(displayCurr),
               };
            })(),
            countryCode: resolvedCountryCode,
            countryName: resolvedCountryName,
            regionName: resolvedRegionName,
            option: details.option,
            route: {
               pickup: data.pickup_location || details.pickup?.address || details.multiDayStore?.[0]?.pickupValue || "Unknown",
               destination: data.dropoff_location || details.dropoff?.address || details.multiDayStore?.[0]?.dropoffValue || "Unknown",
               pickupLoc: {
                  lat: details.pickup?.coordinate?.lat ?? details.multiDayStore?.[0]?.pickupLoc?.coordinate?.lat ?? details.pickup?.lat ?? 36.7137,
                  lng: details.pickup?.coordinate?.lon ?? details.pickup?.coordinate?.lng ?? details.multiDayStore?.[0]?.pickupLoc?.coordinate?.lon ?? details.pickup?.lng ?? -4.4265
               },
               dropoffLoc: {
                  lat: details.dropoff?.coordinate?.lat ?? details.multiDayStore?.[0]?.dropoffLoc?.coordinate?.lat ?? details.dropoff?.lat ?? 36.7210,
                  lng: details.dropoff?.coordinate?.lon ?? details.dropoff?.coordinate?.lng ?? details.multiDayStore?.[0]?.dropoffLoc?.coordinate?.lon ?? details.dropoff?.lng ?? -4.4216
               },
               distance: (() => {
                  const dVal = details.routeDistanceKm ?? details.distance;
                  if (dVal !== undefined && dVal !== null && dVal !== '') {
                     return typeof dVal === 'number' ? `${dVal} km` : String(dVal);
                  }
                  if (Number(data.total_distance_meters) > 0) {
                     return `${Math.round((Number(data.total_distance_meters) / 1000) * 10) / 10} km`;
                  }
                  return "35.0 km";
               })(),
               duration: typeof details.duration === 'number' ? (Math.floor(details.duration / 3600) > 0 ? `${Math.floor(details.duration / 3600)}h ${Math.floor((details.duration % 3600) / 60)}m` : `${Math.floor((details.duration % 3600) / 60)} min`) : (details.duration || "2h 8m"),
               polyline: details.routePolyline || details.multiDayStore?.[0]?.routePolyline || null,
               stops: Array.isArray(details.stops) ? details.stops : []
            },
            schedule: (() => {
               const sched = resolveTripSchedule(details, data, 0);
               const startIso = sched.startLocalIso || data.pickup_date || data.scheduled_at || new Date().toISOString();
               const endIso = sched.endLocalIso || (() => {
                  const baseStart = new Date(startIso);
                  return new Date(baseStart.getTime() + 4 * 60 * 60 * 1000).toISOString();
               })();
               return {
                  start: startIso,
                  end: endIso,
                  startTimeAmPm: sched.startTimeAmPm,
                  finishBadgeText: sched.finishBadgeText,
                  isEstimatedFinish: sched.isEstimatedFinish,
                  actualStart: details.actualStartAt || data.started_at || null,
                  actualEnd: details.actualEndAt || data.completed_at || null,
               };
            })(),
            vehicles: details.option?.vehicles?.reduce((acc: number, v: any) => acc + v.count, 0) || data.vehicle_count || 1,
            totalPax: Number(data.passengers ?? details.passengers ?? details.option?.totalSeats ?? 1),
            vehicleType: details.option?.vehicles?.[0]?.type || details.option?.label || data.vehicle_type || "Van",
            activityType: details.tripType || "Multi-Day",
            contact: {
               firstName: details.contact?.firstName || fallbackName.split(' ')[0] || "Client",
               lastName: details.contact?.lastName || fallbackName.split(' ').slice(1).join(' ') || "",
               email: details.contact?.email || fallbackEmail,
               phone: details.contact?.phone || fallbackPhone
            },
            company: details.company || details.billing?.company || fallbackCompany,
            billingAddress: details.billing?.address || details.contact?.address || "Address not provided",
            notes: details.notes || details.specialInstructions || "No special instructions or notes provided.",
            multiDayStore: (details.multiDayStore && details.multiDayStore.length > 0) ? details.multiDayStore : (
               details.tripType === 'multi-day' ? [
                  {
                     pickupValue: typeof details.pickup === 'object' ? details.pickup.address : (details.pickup || data.pickup_location || "Day 1 Pickup"),
                     dropoffValue: typeof details.dropoff === 'object' ? details.dropoff.address : (details.dropoff || data.dropoff_location || "Day 1 Dropoff"),
                     routePolyline: details.routePolyline
                  },
                  {
                     pickupValue: typeof details.dropoff === 'object' ? details.dropoff.address : (details.dropoff || data.dropoff_location || "Day 2 Pickup"),
                     dropoffValue: typeof details.pickup === 'object' ? details.pickup.address : (details.pickup || data.pickup_location || "Day 2 Dropoff"),
                     routePolyline: details.routePolyline
                  }
               ] : []
            ),
            isThirdParty: details.isThirdParty,
            thirdPartyInfo: details.thirdPartyInfo,
            createdAtIso: data.created_at,
            updatedAtIso: data.updated_at,
            rawRow: {
               started_at: data.started_at || null,
               completed_at: data.completed_at || null,
               updated_at: data.updated_at || null,
               scheduled_at: data.scheduled_at || null,
               pickup_date: data.pickup_date || null,
               start_time: data.start_time || null,
               end_time: data.end_time || null,
            },
            operatorName: data.operator?.company_name || details.operatorName || null,
            customStatusLabel: details.customStatusLabel || null,
            manualStatusTimeline: Array.isArray(details.manualStatusTimeline) ? details.manualStatusTimeline : [],
            rawDetails: details,
         });
         if (Array.isArray(details.modificationHistory)) {
            setModificationHistory(details.modificationHistory);
         }
         if (Array.isArray(details.operatorChangeRequests)) {
            setOperatorChangeRequests(details.operatorChangeRequests);
         } else {
            setOperatorChangeRequests([]);
         }
         const resolvedLifecycle = resolveBookingLifecycleState(data, details, Date.now());
         setBookingStatus(resolvedLifecycle.effectiveDbStatus || 'confirmed');
         if (details?.legalAcceptance?.status === 'signed') {
            setContractStatus('signed');
         }

         // Fetch authoritative audit trail & modification history via server API (bypasses client RLS restrictions)
         let serverLogsLoaded = false;
         try {
            const histRes = await fetch(`/api/trips/${encodeURIComponent(data.id)}/modify`, {
               credentials: 'include',
               cache: 'no-store',
            });
            if (histRes.ok) {
               const histJson = await histRes.json().catch(() => null);
               if (histJson?.success) {
                  if (Array.isArray(histJson.modificationHistory)) {
                     setModificationHistory(histJson.modificationHistory);
                  }
                  if (Array.isArray(histJson.operatorChangeRequests)) {
                     setOperatorChangeRequests(histJson.operatorChangeRequests);
                  }
                  if (Array.isArray(histJson.auditLogs) && histJson.auditLogs.length > 0) {
                     serverLogsLoaded = true;
                     setBookingLogs(
                        histJson.auditLogs
                           .filter((l: any) => String(l.action || '').toLowerCase() !== 'client communication')
                           .map((log: any) => ({
                              id: log.id,
                              timestamp: log.created_at,
                              actor: log.actor || 'System',
                              actorRole: log.actorRole || log.metadata?.actor_role || 'System',
                              requestedBy: log.requestedBy || log.metadata?.requested_by || null,
                              decidedBy: log.decidedBy || log.metadata?.decided_by || null,
                              action: log.action,
                              detail: log.detail || '',
                              metadata: log.metadata || {},
                           }))
                     );
                  }
               }
            }
         } catch { }

         if (!serverLogsLoaded) {
            const { data: logsData } = await supabase
               .from('audit_logs')
               .select('*')
               .or(`metadata->>booking_id.eq.${decodedId},metadata->>id.eq.${decodedId}`)
               .order('created_at', { ascending: false });

            if (Array.isArray(logsData) && logsData.length > 0) {
               setBookingLogs(
                  logsData
                     .filter((log) => String(log.action || '').toLowerCase() !== 'client communication')
                     .map((log) => ({
                        id: log.id,
                        timestamp: log.created_at,
                        actor: log.actor || 'System',
                        action: log.action,
                        detail: log.detail || '',
                        metadata: (log.metadata as any) || {},
                     }))
               );
            } else {
               setBookingLogs([]);
            }
         }
      }

      // Hydrate authoritative server-resolved assigned vehicles (Make, Model, Serie, Plate, Capacity) & drivers (First, Last name)
      const serverVehicles: AssignedVehicleInfo[] = Array.isArray(data?.assigned_vehicles)
         ? data.assigned_vehicles
            .map((v: any) => normalizeAssignedVehicle(v, Number(data?.passengers || 0), String(data?.vehicle_type || "")))
            .filter((v: AssignedVehicleInfo | null): v is AssignedVehicleInfo => Boolean(v))
         : [];

      const serverDrivers: AssignedDriverInfo[] = Array.isArray(data?.assigned_drivers)
         ? data.assigned_drivers
            .map((d: any) => normalizeAssignedDriver(d))
            .filter((d: AssignedDriverInfo | null): d is AssignedDriverInfo => Boolean(d))
         : [];

      if (serverVehicles.length > 0) {
         setPrimaryVehicle(serverVehicles[0]);
         setSecondaryVehicles(serverVehicles.slice(1));
      } else {
         const { data: dbVehicles } = await supabase.from('vehicles').select('*');
         if (Array.isArray(dbVehicles) && dbVehicles.length > 0) {
            const active = dbVehicles.filter(v => v.status !== 'archived');
            setAvailableVehicles(active);
            const matched = data?.vehicle_id
               ? normalizeAssignedVehicle(
                    dbVehicles.find(v => String(v.id) === String(data.vehicle_id)),
                    Number(data?.passengers || 0),
                    String(data?.vehicle_type || "")
                 )
               : null;
            setPrimaryVehicle(matched);
            setSecondaryVehicles([]);
         } else {
            setPrimaryVehicle(null);
            setSecondaryVehicles([]);
         }
      }

      if (serverDrivers.length > 0) {
         setPrimaryDriver(serverDrivers[0]);
         setSecondaryDrivers(serverDrivers.slice(1));
      } else {
         const { data: dbDrivers } = await supabase.from('drivers').select('*');
         if (Array.isArray(dbDrivers) && dbDrivers.length > 0) {
            const active = dbDrivers.filter(d => d.status !== 'archived');
            setAvailableDrivers(active);
            const matched = data?.driver_id
               ? normalizeAssignedDriver(dbDrivers.find(d => String(d.id) === String(data.driver_id)))
               : null;
            setPrimaryDriver(matched);
            setSecondaryDrivers([]);
         } else {
            setPrimaryDriver(null);
            setSecondaryDrivers([]);
         }
      }

      setIsLoading(false);
   };

   useEffect(() => {
      fetchBooking();
      const onCurrencyChange = () => {
         fetchBooking();
      };
      window.addEventListener("transhola:currency-changed", onCurrencyChange);
      window.addEventListener("th:profile-updated", onCurrencyChange);
      return () => {
         window.removeEventListener("transhola:currency-changed", onCurrencyChange);
         window.removeEventListener("th:profile-updated", onCurrencyChange);
      };
   }, [decodedId]);

   useEffect(() => {
      if (
         booking &&
         !autoEditHandledRef.current &&
         searchParams?.get("edit") === "1" &&
         isEligibleForUpdates
      ) {
         autoEditHandledRef.current = true;
         setIsEditTripOpen(true);
      }
   }, [booking, isEligibleForUpdates, searchParams]);

   useClientRealtime(
      ["bookings", "booking_legs", "booking_stops", "dispatch_pings", "vehicles", "drivers"],
      () => {
         fetchBooking();
      },
      {
         bookingId: booking?.id || decodedId,
         bookingRef: booking?.ref || null,
      }
   );

   const [bookingLogs, setBookingLogs] = useState<any[]>([])
   const [isItineraryCollapsed, setIsItineraryCollapsed] = useState(false)
   const [itineraryViewMode, setItineraryViewMode] = useState<"compare" | "booked" | "actual">("compare")

   const splitCompactClientAddress = (rawAddr?: string | null): { headline: string; subline: string; full: string } => {
      const full = String(rawAddr || "Unspecified Location").trim();
      const parts = full.split(",").map((s) => s.trim()).filter(Boolean);
      if (parts.length <= 1) return { headline: full, subline: "", full };
      const firstIsShortCode = parts[0].length <= 12 && /^(building|bldg|gate|terminal|block|plot|\d+)\b/i.test(parts[0]);
      const headlineCount = firstIsShortCode && parts.length >= 2 ? 2 : 1;
      return {
         headline: parts.slice(0, headlineCount).join(", "),
         subline: parts.slice(headlineCount, headlineCount + 3).join(", "),
         full,
      };
   };

   const handleSignContract = async (signatureData: { type: 'drawn' | 'typed', data: string, signerName: string }) => {


      setContractStatus("signed");
      setSignatureOpen(false);
      fetchBooking(); // Refresh the log history to show the new signature
   }

   const isMultiDay = Boolean(booking?.multiDayStore && booking.multiDayStore.length > 1);
   const activeRouteData = isMultiDay ? booking.multiDayStore[activeDayIdx] || booking.multiDayStore[0] : null;

   const activePolyline = activeRouteData?.routePolyline || booking?.route?.polyline;
   const activePickupLoc = activeRouteData?.pickupLoc?.coordinate || activeRouteData?.pickupLoc || booking?.route?.pickupLoc;
   const activeDropoffLoc = activeRouteData?.dropoffLoc?.coordinate || activeRouteData?.dropoffLoc || booking?.route?.dropoffLoc;
   const activePickupName = activeRouteData?.pickupValue || activeRouteData?.pickup?.address || booking?.route?.pickup;
   const activeDropoffName = activeRouteData?.dropoffValue || activeRouteData?.dropoff?.address || booking?.route?.destination;
   const activeStops =
      isMultiDay
         ? (activeRouteData?.stops || [])
         : (Array.isArray(booking?.route?.stops) ? booking.route.stops : []);

   const itineraryComparison = computeTripItineraryComparison({
      status: bookingStatus,
      bookingRow: booking?.rawRow || {
         started_at: booking?.schedule?.actualStart || null,
         completed_at: booking?.schedule?.actualEnd || null,
         updated_at: booking?.updatedAtIso || null,
      },
      details: booking?.rawDetails,
      auditLogs: bookingLogs,
      bookedStartIso: booking?.schedule?.start || null,
      bookedEndIso: booking?.schedule?.end || null,
      pickupAddress: activePickupName,
      dropoffAddress: activeDropoffName,
      stops: activeStops,
   });

   // Computed pseudo-dynamic utilization metrics for assets based on the booking ID.
   const bookingIdStr = String(booking?.id || "default");
   const vehicleUtilization = 60 + ((bookingIdStr.charCodeAt(0) + bookingIdStr.charCodeAt(bookingIdStr.length - 1)) % 35);
   const driverUtilization = 40 + ((bookingIdStr.charCodeAt(1 % bookingIdStr.length) + bookingIdStr.charCodeAt(Math.max(0, bookingIdStr.length - 2))) % 45);

   const vehicleUtilClass = vehicleUtilization > 80 ? "bg-emerald-50 text-emerald-700 border-emerald-200" : vehicleUtilization > 65 ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-amber-50 text-amber-700 border-amber-200";
   const driverUtilClass = driverUtilization > 75 ? "bg-emerald-50 text-emerald-700 border-emerald-200" : driverUtilization > 55 ? "bg-blue-50 text-blue-700 border-blue-200" : "bg-amber-50 text-amber-700 border-amber-200";

   const totalAssetsAssigned = (primaryVehicle ? 1 : 0) + (primaryDriver ? 1 : 0) + secondaryVehicles.length + secondaryDrivers.length;
   const requiredAssetsCount = (booking?.vehicles || 1) * 2;

   return (
      <div className="space-y-4 pt-3 pb-6 px-3 sm:px-6 lg:px-8 w-full max-w-[1680px] mx-auto">
         {isLoading ? (
            <div className="flex flex-col items-center justify-center py-32 space-y-4">
               <Loader2 className="h-8 w-8 text-primary animate-spin" />
               <p className="text-muted-foreground font-bold animate-pulse">Loading secure itinerary details...</p>
            </div>
         ) : !booking ? (
            <div className="flex flex-col items-center justify-center py-32 space-y-4">
               <MapPin className="h-12 w-12 text-muted-foreground opacity-20" />
               <p className="text-xl font-bold text-muted-foreground">Booking not found.</p>
               <Button variant="outline" onClick={() => router.push("/bookings")}>Return to Bookings</Button>
            </div>
         ) : (
            <>
               {/* 1. COMPACT EXECUTIVE HERO HEADER SECTION */}
               <div className="bg-card/85 backdrop-blur-xl border border-border/80 rounded-2xl p-4 sm:px-5 sm:py-4 shadow-xs relative overflow-hidden space-y-3">
                  {/* Decorative background gradient */}
                  <div className="absolute top-0 right-0 -mt-8 -mr-8 w-56 h-56 bg-primary/5 rounded-full blur-3xl pointer-events-none" />
                  <div className="absolute bottom-0 left-1/3 -mb-8 w-44 h-44 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />

                  {/* Top Bar: Navigation, Reference, Status & Actions */}
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3.5 relative z-10">
                     <div className="flex items-start sm:items-center gap-3">
                        <Button
                           variant="outline"
                           size="icon"
                           onClick={() => router.push("/trips")}
                           className="h-9 w-9 shrink-0 rounded-xl border-border/80 bg-background/80 shadow-2xs hover:bg-muted/80 transition-all cursor-pointer"
                        >
                           <ChevronLeft className="h-4 w-4" />
                        </Button>
                        <div className="space-y-1">
                           <div className="flex flex-wrap items-center gap-2">
                              <span className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Booking</span>
                              <div className="flex items-center gap-1.5 bg-muted/60 hover:bg-muted px-2 py-0.5 rounded-lg border border-border/70 transition-colors group">
                                 <span className="font-mono text-xs sm:text-sm font-black tracking-tight text-foreground">{booking.ref}</span>
                                 <button
                                    onClick={handleCopyRef}
                                    title="Copy Reference"
                                    className="text-muted-foreground hover:text-foreground transition-colors"
                                 >
                                    {copiedRef ? <Check className="h-3 w-3 text-emerald-600" /> : <Copy className="h-3 w-3 opacity-60 group-hover:opacity-100" />}
                                 </button>
                              </div>
                              {(booking.rawDetails?.latestAmendmentRef || (Array.isArray(modificationHistory) && modificationHistory.length > 0)) && (
                                 <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 text-[10.5px] font-mono font-black">
                                    Updated Ref: {booking.rawDetails?.latestAmendmentRef || `${booking.ref}-R${modificationHistory.length}`}
                                 </span>
                              )}

                              {/* Status Pill — Unmistakable Semantic Colors (Cancelled is Always Rose/Red, Never Green) */}
                              <div className="flex items-center gap-2">
                                 <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-black uppercase tracking-wider border shadow-2xs ${bookingStatus === 'completed'
                                    ? 'bg-emerald-50 text-emerald-700 border-emerald-200/80 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800'
                                    : bookingStatus === 'cancelled' || bookingStatus === 'canceled'
                                       ? 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800'
                                       : bookingStatus === 'no_show' || bookingStatus === 'delayed' || bookingStatus === 'on_hold'
                                          ? 'bg-amber-50 text-amber-700 border-amber-200/80 dark:bg-amber-950/40 dark:text-amber-400 dark:border-amber-800'
                                          : bookingStatus === 'in_progress' || bookingStatus === 'en_route' || bookingStatus === 'arrived'
                                             ? 'bg-indigo-50 text-indigo-700 border-indigo-200/80 dark:bg-indigo-950/40 dark:text-indigo-400 dark:border-indigo-800'
                                             : 'bg-sky-50 text-sky-700 border-sky-200/80 dark:bg-sky-950/40 dark:text-sky-400 dark:border-sky-800'
                                    }`}>
                                    <span className={`h-1.5 w-1.5 rounded-full ${bookingStatus === 'cancelled' || bookingStatus === 'canceled'
                                       ? 'bg-rose-600'
                                       : bookingStatus === 'no_show' || bookingStatus === 'delayed' || bookingStatus === 'on_hold'
                                          ? 'bg-amber-500 animate-pulse'
                                          : bookingStatus === 'completed'
                                             ? 'bg-emerald-500'
                                             : bookingStatus === 'in_progress' || bookingStatus === 'en_route' || bookingStatus === 'arrived'
                                                ? 'bg-indigo-500 animate-pulse'
                                                : 'bg-sky-500'
                                       }`} />
                                    {isCancelledTrip
                                       ? 'Cancelled'
                                       : (booking.customStatusLabel || bookingStatus.replace(/_/g, ' '))}
                                 </span>
                              </div>

                              <span className="hidden md:inline text-border">|</span>
                              <span className="text-xs text-muted-foreground font-medium inline-flex flex-wrap items-center gap-1.5">
                                 <span>Reserved by <strong className="text-foreground font-bold">{booking.customerName}</strong></span>
                                 <span>&bull;</span>
                                 <span className="capitalize font-semibold text-foreground/80">{booking.activityType}</span>
                                 {booking.isThirdParty && booking.thirdPartyInfo && (
                                    <span className="px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-amber-700 bg-amber-100/70 rounded-md border border-amber-200/70">
                                       Agency: {booking.thirdPartyInfo.company || `${booking.thirdPartyInfo.firstName} ${booking.thirdPartyInfo.lastName}`}
                                    </span>
                                 )}
                              </span>
                           </div>
                        </div>
                     </div>

                     {/* Price & Action Buttons */}
                     <div className="flex flex-wrap items-center justify-between lg:justify-end gap-3 border-t lg:border-t-0 pt-3 lg:pt-0 border-border/60">
                        <div className="text-left lg:text-right">
                           <div className="flex items-baseline gap-2">
                              <span className="text-[10px] font-black uppercase text-muted-foreground tracking-widest hidden xl:inline">
                                 {modificationHistory.length > 0 ? "Revised Total" : "Total"}
                              </span>
                              <span className="text-2xl font-black text-foreground tracking-tight leading-none">
                                 {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "EUR" }).format(booking.price)}
                              </span>
                              <span className={`text-[9.5px] font-black uppercase px-2 py-0.5 rounded-full border ${isCancelledTrip
                                 ? "text-rose-700 bg-rose-50 border-rose-200 dark:text-rose-400 dark:bg-rose-950/40 dark:border-rose-800"
                                 : isMissedOrNoShow
                                    ? "text-amber-700 bg-amber-50 border-amber-200 dark:text-amber-400 dark:bg-amber-950/40 dark:border-amber-800"
                                    : "text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800"
                                 }`}>
                                 {isCancelledTrip ? "Cancelled" : isCompletedTrip ? "Completed • Paid" : isMissedOrNoShow ? "Schedule Elapsed" : "Paid in Full"}
                              </span>
                           </div>
                           {Number(booking.originalBookingAmount || 0) > 0 &&
                              Math.abs(Number(booking.price || 0) - Number(booking.originalBookingAmount || 0)) > 0.01 && (
                                 <div className="mt-0.5 text-[10.5px] font-bold text-muted-foreground flex flex-wrap items-center lg:justify-end gap-1.5">
                                    <span>
                                       Original:{" "}
                                       <span className="line-through opacity-80">
                                          {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "EUR" }).format(Number(booking.originalBookingAmount))}
                                       </span>
                                    </span>
                                    <span className="text-emerald-700 dark:text-emerald-400 font-black">
                                       ({Number(booking.price) > Number(booking.originalBookingAmount) ? "+" : "-"}
                                       {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "EUR" }).format(Math.abs(Number(booking.price) - Number(booking.originalBookingAmount)))} net adjustment)
                                    </span>
                                 </div>
                              )}
                           {Array.isArray(booking.additionalServices) && booking.additionalServices.length > 0 && (
                              <div className="mt-0.5 flex flex-wrap items-center lg:justify-end gap-1.5 text-[10.5px] font-bold text-muted-foreground">
                                 <span>
                                    Vehicle:{" "}
                                    <strong className="text-foreground">
                                       {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "EUR" }).format(Number(booking.vehicleCost || 0))}
                                    </strong>
                                 </span>
                                 {booking.additionalServices.map((svc: any, sIdx: number) => (
                                    <span key={sIdx} className="text-blue-600 dark:text-blue-400">
                                       + {svc.label}:{" "}
                                       <strong>
                                          {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "EUR" }).format(Number(svc.grossAmount || 0))}
                                       </strong>
                                    </span>
                                 ))}
                              </div>
                           )}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                           {isEligibleForUpdates && (
                              <>
                                 <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setIsEditTripOpen(true)}
                                    className="rounded-xl font-black text-xs gap-1.5 h-8 border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-blue-400 hover:bg-blue-600 hover:text-white hover:border-blue-600 cursor-pointer transition-all"
                                 >
                                    <Pencil className="h-3.5 w-3.5" />
                                    <span>Edit Trip</span>
                                 </Button>
                                 <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setIsCancelModalOpen(true)}
                                    className="rounded-xl font-bold text-xs gap-1.5 h-8 border-rose-200 text-rose-700 hover:bg-rose-50 cursor-pointer transition-all"
                                 >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Cancel Trip</span>
                                 </Button>
                              </>
                           )}
                           <Button
                              variant="outline"
                              size="sm"
                              onClick={handleShareTrip}
                              className="rounded-xl font-bold text-xs gap-1.5 h-8 border-border/80 hover:bg-muted cursor-pointer"
                           >
                              {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Share2 className="h-3.5 w-3.5" />}
                              <span>{copiedLink ? "Link Copied" : "Share"}</span>
                           </Button>
                           <Button
                              variant="outline"
                              size="sm"
                              onClick={() => window.print()}
                              className="rounded-xl font-bold text-xs gap-1.5 h-8 border-border/80 hover:bg-muted cursor-pointer"
                           >
                              <Printer className="h-3.5 w-3.5" />
                              <span>Itinerary</span>
                           </Button>
                           <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                 setActiveTab("client_comm");
                                 setVoipTriggerCount((c) => c + 1);
                              }}
                              className="rounded-xl font-bold text-xs gap-1.5 h-8 border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-600 hover:text-white hover:border-emerald-600 cursor-pointer transition-all"
                           >
                              <PhoneCall className="h-3.5 w-3.5" />
                              <span>VoIP Call</span>
                           </Button>
                           <Button
                              variant="default"
                              size="sm"
                              onClick={() => setActiveTab("client_comm")}
                              className="rounded-xl font-bold text-xs gap-1.5 h-8 shadow-xs bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                           >
                              <MessageSquare className="h-3.5 w-3.5" />
                              <span>Live Trip Chat</span>
                           </Button>
                        </div>
                     </div>
                  </div>

                  {/* Unified Slim Lifecycle & 360° Review Action Strip (Single Compact Bar — Zero Duplicate Banners) */}
                  {(isCancelledTrip || isMissedOrNoShow || isCompletedTrip || isActiveInMotion) && (
                  <div className={`rounded-xl border px-3.5 py-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${isCancelledTrip
                     ? "bg-rose-50/80 border-rose-200 text-rose-900"
                     : isMissedOrNoShow
                        ? "bg-amber-50/90 border-amber-200 text-amber-950"
                        : isCompletedTrip
                           ? "bg-emerald-50/75 border-emerald-200 text-emerald-950"
                           : "bg-indigo-50/80 border-indigo-200 text-indigo-950"
                     }`}>
                     <div className="flex items-start sm:items-center gap-2.5">
                        <div className={`h-7 w-7 rounded-lg flex items-center justify-center shrink-0 ${isCancelledTrip
                           ? "bg-rose-600 text-white"
                           : isMissedOrNoShow
                              ? "bg-amber-500 text-white"
                              : isCompletedTrip
                                 ? "bg-emerald-600 text-white"
                                 : "bg-indigo-600 text-white"
                           }`}>
                           {isCancelledTrip || isMissedOrNoShow ? (
                              <AlertTriangle className="h-3.5 w-3.5" />
                           ) : isCompletedTrip ? (
                              <CheckCircle2 className="h-3.5 w-3.5" />
                           ) : (
                              <Navigation className="h-3.5 w-3.5" />
                           )}
                        </div>
                        <div className="text-xs leading-snug">
                           {isCancelledTrip ? (
                              <>
                                 <span className="font-black">Reservation Cancelled — Trip Modifications Locked. </span>
                                 {(extractBookingCancellationReason(booking?.rawDetails) || policySettlement?.reason) && (
                                    <span className="text-[11px] font-bold text-rose-800">
                                       Reason: &ldquo;{extractBookingCancellationReason(booking?.rawDetails) || policySettlement?.reason}&rdquo;.{" "}
                                    </span>
                                 )}
                                 <span className="text-[11px] opacity-85">
                                    {policySettlement?.summaryDetail ||
                                       "Review the audit log or book a new trip."}
                                    {policySettlement?.creditExpiresAt && (
                                       <strong className="ml-1">
                                          Credit Voucher {policySettlement.creditVoucherId ? `#${policySettlement.creditVoucherId} • ` : ""}
                                          Valid until {new Date(policySettlement.creditExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
                                       </strong>
                                    )}
                                 </span>
                              </>
                           ) : isMissedOrNoShow ? (
                              <>
                                 <span className="font-black">
                                    {bookingStatus === "no_show"
                                       ? `No-Show Policy Applied — ${policySettlement?.summaryHeadline || "Self-Service Edits Locked"}. `
                                       : "Scheduled Pickup Window Elapsed — Self-Service Edits Locked. "}
                                 </span>
                                 <span className="text-[11px] opacity-85">
                                    {policySettlement?.summaryDetail ||
                                       "Contact 24/7 Dispatch Support or book a replacement transfer."}
                                 </span>
                              </>
                           ) : isCompletedTrip ? (
                              <>
                                 <span className="font-black">Trip Completed — Share Your 360° Chauffeur &amp; Vehicle Rating. </span>
                                 <span className="text-[11px] opacity-85">Print your official receipt, rate punctuality &amp; cabin care to unlock chauffeur feedback, or open a Lost &amp; Found inquiry.</span>
                              </>
                           ) : (
                              <>
                                 <span className="font-black">Live Service Active — Coordinate Directly with Dispatch. </span>
                                 <span className="text-[11px] opacity-85">Self-service edits are locked while your fleet is active; use Live Tracking or Chat &amp; VoIP.</span>
                              </>
                           )}
                        </div>
                     </div>

                     <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                        {isActiveInMotion && (
                           <Button
                              size="sm"
                              onClick={() => setActiveTab("operations")}
                              className="h-7 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold gap-1.5 cursor-pointer"
                           >
                              <Activity className="h-3 w-3" /> Open Live Tracking
                           </Button>
                        )}
                        {isMissedOrNoShow && (
                           <>
                              <Button
                                 size="sm"
                                 onClick={() => setActiveTab("client_comm")}
                                 className="h-7 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold gap-1.5 cursor-pointer"
                              >
                                 <MessageSquare className="h-3 w-3" /> Contact Dispatch
                              </Button>
                              <Button
                                 size="sm"
                                 variant="outline"
                                 onClick={() => router.push("/?intent=booking")}
                                 className="h-7 rounded-lg bg-white text-amber-900 border-amber-300 hover:bg-amber-100 text-[11px] font-bold cursor-pointer"
                              >
                                 Rebook Trip
                              </Button>
                           </>
                        )}
                        {isCompletedTrip && (
                           <>
                              <Button
                                 size="sm"
                                 onClick={() => setActiveTab("reviews")}
                                 className="h-7 rounded-lg bg-amber-500 hover:bg-amber-600 text-slate-950 text-[11px] font-black gap-1 cursor-pointer"
                              >
                                 <Star className="h-3 w-3 fill-current" /> Rate Trip Experience
                              </Button>
                              <Button
                                 size="sm"
                                 variant="outline"
                                 onClick={() => router.push("/?intent=booking")}
                                 className="h-7 rounded-lg bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-100 text-[11px] font-bold cursor-pointer"
                              >
                                 Book Again
                              </Button>
                           </>
                        )}
                        {isCancelledTrip && (
                           <>
                              <Button
                                 size="sm"
                                 variant="outline"
                                 onClick={() => setActiveTab("history")}
                                 className="h-7 rounded-lg bg-white text-rose-900 border-rose-300 hover:bg-rose-100 text-[11px] font-bold gap-1 cursor-pointer"
                              >
                                 <History className="h-3 w-3" /> Audit Log
                              </Button>
                              <Button
                                 size="sm"
                                 onClick={() => router.push("/?intent=booking")}
                                 className="h-7 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                 Book New Trip
                              </Button>
                           </>
                        )}
                     </div>
                  </div>
                  )}

                  {/* Slim Horizontal 5-Step Journey Progress Bar */}
                  <div className="pt-2 border-t border-border/60">
                     <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 relative">
                        {[
                           {
                              step: 1,
                              title: "Booked",
                              desc: booking.createdAtIso
                                 ? new Date(booking.createdAtIso).toLocaleDateString("en-US", { month: "short", day: "2-digit", year: "numeric" })
                                 : "Confirmed",
                              done: true,
                              current: false,
                           },
                           {
                              step: 2,
                              title: "Reservation Confirmed",
                              desc: "TransHola Verified Fleet",
                              done: true,
                              current: bookingStatus === 'confirmed' || bookingStatus === 'assigned',
                           },
                           {
                              step: 3,
                              title: "Chauffeur En Route",
                              desc: bookingStatus === 'arrived' ? "Arrived at curb" : "Prior to pickup",
                              done: ['en_route', 'arrived', 'in_progress', 'completed'].includes(bookingStatus),
                              current: bookingStatus === 'en_route' || bookingStatus === 'arrived',
                           },
                           {
                              step: 4,
                              title: booking.customStatusLabel && !['completed', 'cancelled'].includes(bookingStatus) ? booking.customStatusLabel : "Trip In Progress",
                              desc: "Active service",
                              done: ['in_progress', 'completed'].includes(bookingStatus),
                              current: bookingStatus === 'in_progress' || bookingStatus === 'delayed' || bookingStatus === 'on_hold',
                           },
                           {
                              step: 5,
                              title: "Completed",
                              desc: "Final arrival",
                              done: bookingStatus === 'completed',
                              current: bookingStatus === 'completed',
                           },
                        ].map((item) => (
                           <div key={item.step} className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-muted/30 border border-border/50">
                              <div className={`h-6 w-6 rounded-lg flex items-center justify-center shrink-0 text-[11px] font-black transition-all ${item.done
                                 ? 'bg-emerald-500 text-white shadow-2xs shadow-emerald-500/20'
                                 : item.current
                                    ? 'bg-primary text-primary-foreground animate-pulse'
                                    : 'bg-muted text-muted-foreground border border-border/60'
                                 }`}>
                                 {item.done ? <Check className="h-3.5 w-3.5" /> : item.step}
                              </div>
                              <div className="min-w-0">
                                 <p className="text-[11.5px] font-bold text-foreground truncate leading-tight">{item.title}</p>
                                 <p className="text-[9.5px] text-muted-foreground truncate leading-tight">{item.desc}</p>
                              </div>
                           </div>
                        ))}
                     </div>
                  </div>
               </div>

               {/* PENDING OPERATOR CHANGE APPROVAL GATE (CLIENT OR SUPERADMIN MUST ACCEPT) */}
               {operatorChangeRequests.some((r: any) => r.state === "pending") && (
                  <div className="rounded-3xl border-2 border-amber-300 bg-amber-50/90 p-5 sm:p-6 shadow-sm space-y-4">
                     <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                           <div className="h-9 w-9 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0">
                              <AlertTriangle className="h-4 w-4" />
                           </div>
                           <div>
                              <h3 className="text-sm sm:text-base font-black text-amber-950">
                                 Approval Required: Operating Partner Proposed a Trip Change
                              </h3>
                              <p className="text-xs text-amber-800">
                                 Operator updates never take effect automatically — review the proposed change below to accept or decline.
                              </p>
                           </div>
                        </div>
                        <Badge className="bg-amber-600 text-white font-black text-[10px]">
                           {operatorChangeRequests.filter((r: any) => r.state === "pending").length} PENDING DECISION
                        </Badge>
                     </div>

                     <div className="space-y-3">
                        {operatorChangeRequests
                           .filter((r: any) => r.state === "pending")
                           .map((req: any) => (
                              <div
                                 key={req.id}
                                 className="rounded-2xl border border-amber-200 bg-white p-4 space-y-3 shadow-2xs"
                              >
                                 <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                                    <div className="flex items-center gap-2 flex-wrap">
                                       <Badge variant="outline" className="border-indigo-200 bg-indigo-50 text-indigo-800 font-black text-[10px]">
                                          FLEET OPERATOR PROPOSAL
                                       </Badge>
                                       <span className="font-black text-slate-900">
                                          Requested by {req.requestedBy?.companyName || req.requestedBy?.displayActor || "Operating Partner"}
                                       </span>
                                    </div>
                                    <span className="text-[11px] font-mono text-slate-500">
                                       {req.createdAt ? new Date(req.createdAt).toLocaleString() : ""}
                                    </span>
                                 </div>

                                 {Array.isArray(req.changes) && req.changes.length > 0 && (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                       {req.changes.map((ch: any, idx: number) => (
                                          <div key={`${ch.field}-${idx}`} className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                                             <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 block">
                                                {ch.label}
                                             </span>
                                             <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                                <span className="line-through text-slate-400">{ch.before}</span>
                                                <ArrowRight className="w-3 h-3 text-amber-600 shrink-0" />
                                                <strong className="text-slate-950">{ch.after}</strong>
                                             </div>
                                          </div>
                                       ))}
                                    </div>
                                 )}

                                 {req.reason && (
                                    <p className="text-xs text-slate-600 italic">
                                       Operator Note: &ldquo;{req.reason}&rdquo;
                                    </p>
                                 )}

                                 <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2 border-t border-slate-100">
                                    <Input
                                       value={decisionNotes[req.id] || ""}
                                       onChange={(e) =>
                                          setDecisionNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                                       }
                                       placeholder="Optional note (recorded in Job Audit Log)..."
                                       className="h-9 text-xs rounded-xl flex-1"
                                    />
                                    <div className="flex items-center gap-2 justify-end shrink-0">
                                       <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          disabled={decidingReqId === req.id}
                                          onClick={() => handleDecideOperatorChange(req.id, "reject")}
                                          className="h-9 rounded-xl font-bold text-xs border-rose-200 text-rose-700 hover:bg-rose-50 gap-1 cursor-pointer"
                                       >
                                          <X className="h-3.5 w-3.5" /> Decline Change
                                       </Button>
                                       <Button
                                          type="button"
                                          size="sm"
                                          disabled={decidingReqId === req.id}
                                          onClick={() => handleDecideOperatorChange(req.id, "accept")}
                                          className="h-9 rounded-xl font-black text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5 cursor-pointer"
                                       >
                                          {decidingReqId === req.id ? (
                                             <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                          ) : (
                                             <CheckCircle2 className="h-3.5 w-3.5" />
                                          )}
                                          Accept &amp; Apply Change
                                       </Button>
                                    </div>
                                 </div>
                              </div>
                           ))}
                     </div>
                  </div>
               )}

               {/* 2. MODERN TABS NAVIGATION */}
               <Tabs defaultValue="overview" value={activeTab} onValueChange={setActiveTab} className="w-full flex-col space-y-3.5">
                  <div className="bg-muted/40 p-1 rounded-xl border border-border/80 flex items-center justify-start gap-1 overflow-x-auto hide-scrollbar">
                     <TabsList className="bg-transparent h-auto p-0 gap-1">
                        <TabsTrigger
                           value="overview"
                           className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5"
                        >
                           <Sparkles className="h-3.5 w-3.5 text-primary" />
                           <span>Overview</span>
                        </TabsTrigger>
                        <TabsTrigger
                           value="operations"
                           className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5"
                        >
                           <Navigation className="h-3.5 w-3.5 text-blue-500" />
                           <span>Journey</span>
                        </TabsTrigger>
                        <TabsTrigger
                           value="client_comm"
                           className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5 relative"
                        >
                           <MessageSquare className="h-3.5 w-3.5 text-emerald-600" />
                           <span>Communication</span>
                           {hasUnread && (
                              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                           )}
                        </TabsTrigger>
                        <TabsTrigger
                           value="files"
                           className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5"
                        >
                           <FileText className="h-3.5 w-3.5 text-amber-500" />
                           <span>Agreements</span>
                        </TabsTrigger>
                        {["en_route", "in_progress", "completed"].includes(bookingStatus) && (
                           <TabsTrigger
                              value="lost_found"
                              className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5"
                           >
                              <Search className="h-3.5 w-3.5 text-rose-500" />
                              <span>Lost & Found</span>
                           </TabsTrigger>
                        )}
                        {bookingStatus === "completed" && (
                           <TabsTrigger
                              value="reviews"
                              className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5"
                           >
                              <Star className="h-3.5 w-3.5 text-yellow-500" />
                              <span>Reviews</span>
                           </TabsTrigger>
                        )}
                        <TabsTrigger
                           value="history"
                           className="rounded-lg px-3.5 py-2 font-bold text-xs data-[state=active]:bg-background data-[state=active]:text-foreground data-[state=active]:shadow-xs transition-all gap-1.5"
                        >
                           <History className="h-3.5 w-3.5 text-slate-500" />
                           <span>Job Audit Log</span>
                           {(modificationHistory.length + bookingLogs.length) > 0 && (
                              <span className="px-1.5 py-0.5 rounded-full bg-blue-600 text-white text-[10px] font-black leading-none">
                                 {Math.max(modificationHistory.length, bookingLogs.length)}
                              </span>
                           )}
                        </TabsTrigger>
                     </TabsList>
                  </div>

                  {/* 3. WIDESCREEN MINIMAL-SCROLL OVERVIEW COMMAND DECK */}
                  <TabsContent value="overview" className="mt-0 space-y-4">
                     <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                        {/* LEFT RAIL (3 cols on xl, 4 cols on lg): Compact Trip Timing, Fare & Assigned Partner */}
                        <div className="lg:col-span-4 xl:col-span-3 space-y-3.5">
                           {/* Card 1: Trip Timing & Schedule */}
                           <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden">
                              <CardHeader className="px-4 py-2.5 border-b border-border/60 bg-muted/20">
                                 <CardTitle className="flex items-center gap-2 font-black text-sm">
                                    <Clock className="h-4 w-4 text-primary" />
                                    Trip Timing &amp; Schedule
                                 </CardTitle>
                              </CardHeader>
                              <CardContent className="p-3.5 space-y-3">
                                 <div>
                                    <span className="text-[9.5px] font-black uppercase text-muted-foreground tracking-widest block mb-1">Schedule Adherence</span>
                                    <div className="flex items-center">
                                       <CountdownTimer
                                          targetDate={booking.schedule.start}
                                          status={bookingStatus}
                                          adherenceLabel={itineraryComparison.overallAdherenceLabel}
                                          adherenceTone={itineraryComparison.overallAdherenceTone}
                                       />
                                    </div>
                                 </div>

                                 {/* Compact Bento Stats Grid */}
                                 <div className="grid grid-cols-2 gap-2">
                                    <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-0.5">
                                       <div className="flex items-center gap-1 text-muted-foreground">
                                          <Users className="h-3 w-3" />
                                          <span className="text-[9.5px] font-black uppercase tracking-wider">Passengers</span>
                                       </div>
                                       <p className="text-sm font-black text-foreground">{booking.totalPax} Pax</p>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-0.5">
                                       <div className="flex items-center gap-1 text-muted-foreground">
                                          <CarFront className="h-3 w-3" />
                                          <span className="text-[9.5px] font-black uppercase tracking-wider">Vehicles</span>
                                       </div>
                                       <p className="text-sm font-black text-foreground truncate" title={`${booking.vehicles} × ${booking.vehicleType}`}>
                                          {booking.vehicles} × {booking.vehicleType}
                                       </p>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-0.5">
                                       <div className="flex items-center gap-1 text-muted-foreground">
                                          <MapIcon className="h-3 w-3" />
                                          <span className="text-[9.5px] font-black uppercase tracking-wider">Distance</span>
                                       </div>
                                       <p className="text-sm font-black text-foreground">{booking.route.distance}</p>
                                    </div>
                                    <div className="p-2.5 rounded-xl bg-muted/40 border border-border/60 space-y-0.5">
                                       <div className="flex items-center gap-1 text-muted-foreground">
                                          <Timer className="h-3 w-3" />
                                          <span className="text-[9.5px] font-black uppercase tracking-wider">
                                             {itineraryComparison.isCompleted && itineraryComparison.actualDurationMinutes !== null
                                                ? "Actual Span"
                                                : "Est. Driving"}
                                          </span>
                                       </div>
                                       <p className="text-sm font-black text-foreground">
                                          {itineraryComparison.isCompleted && itineraryComparison.actualDurationMinutes !== null
                                             ? formatMinutesHuman(itineraryComparison.actualDurationMinutes)
                                             : booking.route.duration}
                                       </p>
                                       {itineraryComparison.isCompleted && itineraryComparison.bookedDurationMinutes !== null && (
                                          <p className="text-[9.5px] font-bold text-muted-foreground leading-tight">
                                             Booked: {formatMinutesHuman(itineraryComparison.bookedDurationMinutes)}
                                          </p>
                                       )}
                                    </div>
                                 </div>
                              </CardContent>
                           </Card>

                           {/* Card 2: Booking Fare & Payment Settlement Summary */}
                           <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden">
                              <CardHeader className="px-4 py-2.5 border-b border-border/60 bg-muted/20">
                                 <div className="flex items-center justify-between gap-2">
                                    <CardTitle className="flex items-center gap-1.5 font-black text-sm">
                                       <Coins className="h-4 w-4 text-primary" />
                                       Booking Summary &amp; Fare
                                    </CardTitle>
                                    <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full whitespace-nowrap">
                                       No Duplicate Charge
                                    </span>
                                 </div>
                              </CardHeader>
                              <CardContent className="p-3.5 space-y-2 text-xs">
                                 {Number(booking.originalBookingAmount || 0) > 0 &&
                                    (modificationHistory.length > 0 ||
                                       Math.abs(Number(booking.price || 0) - Number(booking.originalBookingAmount || 0)) > 0.01) && (
                                       <div className="flex items-center justify-between text-muted-foreground pb-1.5 border-b border-border/60">
                                          <span className="font-semibold">Original Booking Amount</span>
                                          <span className="font-mono font-bold text-foreground">
                                             {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(booking.originalBookingAmount))}
                                          </span>
                                       </div>
                                    )}

                                 <div className="flex items-center justify-between gap-2 text-muted-foreground">
                                    <span className="font-medium truncate">
                                       Vehicle ({booking.vehicles} &times; {booking.vehicleType} &middot; {booking.totalPax} Pax)
                                    </span>
                                    <span className="font-mono font-bold text-foreground shrink-0">
                                       {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(booking.baseVehicleCharterCost ?? booking.vehicleCost ?? booking.price))}
                                    </span>
                                 </div>

                                 {Number(booking.intermediateStopCharge || 0) > 0 && (
                                    <div className="flex items-center justify-between text-amber-700 dark:text-amber-400">
                                       <span className="font-semibold">
                                          Intermediate Stops ({activeStops.length || 1})
                                       </span>
                                       <span className="font-mono font-bold">
                                          +{new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(booking.intermediateStopCharge))}
                                       </span>
                                    </div>
                                 )}

                                 {Array.isArray(booking.additionalServices) &&
                                    booking.additionalServices.map((svc: any, sIdx: number) => (
                                       <div key={sIdx} className="flex items-center justify-between text-blue-700 dark:text-blue-400">
                                          <span className="font-semibold">{svc.label}</span>
                                          <span className="font-mono font-bold">
                                             +{new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(svc.grossAmount || 0))}
                                          </span>
                                       </div>
                                    ))}

                                 <div className="pt-2 border-t border-border/70 flex items-center justify-between">
                                    <span className="text-xs font-black text-foreground">
                                       {modificationHistory.length > 0 ? "Revised Booking Total" : "Confirmed Total"}
                                    </span>
                                    <span className="font-mono text-sm font-black text-emerald-700 dark:text-emerald-400">
                                       {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(booking.price || 0))}
                                    </span>
                                 </div>

                                 {Array.isArray(booking.paymentLedger) && booking.paymentLedger.length > 1 && (
                                    <div className="pt-1.5 border-t border-dashed border-border/60 space-y-1">
                                       <span className="text-[9.5px] font-black uppercase tracking-widest text-muted-foreground block">
                                          Payment Ledger
                                       </span>
                                       {booking.paymentLedger.map((item: any, lIdx: number) => (
                                          <div key={item.id || lIdx} className="flex items-center justify-between text-[11px]">
                                             <span className="text-muted-foreground truncate max-w-[170px]">
                                                {item.label || item.ref}
                                             </span>
                                             <span className={`font-mono font-bold ${Number(item.amount) < 0 ? "text-emerald-600" : "text-foreground"}`}>
                                                {Number(item.amount) > 0 && lIdx > 0 ? "+" : ""}
                                                {new Intl.NumberFormat("en-US", { style: "currency", currency: item.currency || booking.currency || "AED" }).format(Number(item.amount || 0))}
                                             </span>
                                          </div>
                                       ))}
                                    </div>
                                 )}
                              </CardContent>
                           </Card>

                           {/* Card 3: Assigned Partner & Fleet (Compact Stack) */}
                           <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden">
                              <CardHeader className="px-4 py-2.5 border-b border-border/60 bg-muted/20">
                                 <div className="flex items-center justify-between">
                                    <CardTitle className="flex items-center gap-1.5 font-black text-sm">
                                       <ShieldCheck className="h-4 w-4 text-emerald-600" />
                                       Assigned Partner &amp; Fleet
                                    </CardTitle>
                                    <span className="text-[9.5px] font-bold text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-2 py-0.5 rounded-full flex items-center gap-1">
                                       <CheckCircle className="h-3 w-3 text-emerald-600" />
                                       Verified
                                    </span>
                                 </div>
                              </CardHeader>
                              <CardContent className="p-3.5 space-y-2.5">
                                 {/* Operator Profile */}
                                 <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60 flex items-center justify-between gap-2">
                                    <div className="min-w-0">
                                       <p className="text-[9.5px] font-black uppercase text-muted-foreground tracking-widest">Platform-Mediated Fleet</p>
                                       <h4 className="text-xs font-black text-foreground truncate">
                                          TransHola Verified Fleet Partner
                                       </h4>
                                       <p className="text-[11px] text-muted-foreground truncate">{booking?.regionName ? `${booking.regionName}, ${booking.countryName}` : (booking?.countryName || 'Regional Dispatch Corridor')}</p>
                                    </div>
                                    <Button
                                       variant="ghost"
                                       size="sm"
                                       onClick={() => setActiveTab("client_comm")}
                                       className="h-7 px-2.5 rounded-lg text-[11px] font-bold gap-1 text-primary hover:text-primary hover:bg-primary/10 cursor-pointer shrink-0"
                                    >
                                       <span>Chat</span>
                                       <ArrowUpRight className="h-3 w-3" />
                                    </Button>
                                 </div>

                                 {/* Assigned Vehicle(s) Details: Make, Model, Serie, Plate Number, Capacity */}
                                 {primaryVehicle ? (
                                    <div className="space-y-2">
                                       {[primaryVehicle, ...secondaryVehicles].map((veh: any, vIdx: number) => {
                                          const v = normalizeAssignedVehicle(veh, booking.totalPax, booking.vehicleType) || veh;
                                          return (
                                             <div key={v.id || `ov-veh-${vIdx}`} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 space-y-2">
                                                <div className="flex items-center justify-between gap-2">
                                                   <div className="flex items-center gap-2.5 min-w-0">
                                                      <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                                                         <Bus className="h-4 w-4" />
                                                      </div>
                                                      <div className="min-w-0">
                                                         <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground">
                                                            {vIdx === 0 ? "Assigned Vehicle" : `Assigned Vehicle #${vIdx + 1}`}
                                                         </p>
                                                         <p className="font-black text-xs text-foreground truncate">
                                                            {v.make} {v.model}
                                                         </p>
                                                      </div>
                                                   </div>
                                                   <Badge variant="secondary" className="font-mono font-black text-[9.5px] px-1.5 py-0.5 border shrink-0">
                                                      {v.plateNumber || v.license_plate || "Pending Plate"}
                                                   </Badge>
                                                </div>
                                                <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                                                   <div className="bg-background/80 rounded-lg px-2 py-1 border border-border/50">
                                                      <span className="block text-[8.5px] font-black uppercase tracking-wider text-muted-foreground">Make / Model</span>
                                                      <span className="font-bold text-foreground truncate block">{v.make} · {v.model}</span>
                                                   </div>
                                                   <div className="bg-background/80 rounded-lg px-2 py-1 border border-border/50">
                                                      <span className="block text-[8.5px] font-black uppercase tracking-wider text-muted-foreground">Serie</span>
                                                      <span className="font-bold text-foreground truncate block">{v.serie || v.series || "Standard"}</span>
                                                   </div>
                                                   <div className="bg-background/80 rounded-lg px-2 py-1 border border-border/50">
                                                      <span className="block text-[8.5px] font-black uppercase tracking-wider text-muted-foreground">Plate Number</span>
                                                      <span className="font-mono font-bold text-foreground truncate block">{v.plateNumber || v.license_plate || "Pending"}</span>
                                                   </div>
                                                   <div className="bg-background/80 rounded-lg px-2 py-1 border border-border/50">
                                                      <span className="block text-[8.5px] font-black uppercase tracking-wider text-muted-foreground">Capacity</span>
                                                      <span className="font-bold text-foreground truncate block">{v.capacity || v.pax_capacity || booking.totalPax} Pax</span>
                                                   </div>
                                                </div>
                                             </div>
                                          );
                                       })}
                                    </div>
                                 ) : (
                                    <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60 space-y-2">
                                       <div className="flex items-center justify-between gap-2">
                                          <div className="flex items-center gap-2.5 min-w-0">
                                             <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                                                <Bus className="h-4 w-4" />
                                             </div>
                                             <div className="min-w-0">
                                                <p className="font-bold text-xs text-foreground truncate">
                                                   {booking.vehicles} × {booking.vehicleType}
                                                </p>
                                                <p className="text-[10.5px] text-muted-foreground truncate">
                                                   Capacity: {booking.totalPax} Pax &bull; Awaiting Vehicle Plate &amp; Unit Assignment
                                                </p>
                                             </div>
                                          </div>
                                       </div>
                                       <div className="flex flex-wrap gap-1">
                                          {["A/C", "Luggage", "Clean Cabin", "Insured"].map((amenity) => (
                                             <span key={amenity} className="text-[9.5px] font-semibold text-muted-foreground bg-background/80 px-1.5 py-0.5 rounded border border-border/50">
                                                {amenity}
                                             </span>
                                          ))}
                                       </div>
                                    </div>
                                 )}

                                 {/* Assigned Driver(s): First Name & Last Name */}
                                 {primaryDriver ? (
                                    <div className="space-y-2">
                                       {[primaryDriver, ...secondaryDrivers].map((drv: any, dIdx: number) => {
                                          const d = normalizeAssignedDriver(drv) || drv;
                                          const firstName = d.firstName || d.first_name || "";
                                          const lastName = d.lastName || d.last_name || "";
                                          const fullName = d.fullName || `${firstName} ${lastName}`.trim() || "Assigned Driver";
                                          return (
                                             <div key={d.id || `ov-drv-${dIdx}`} className="p-2.5 rounded-xl bg-muted/30 border border-border/60 space-y-2">
                                                <div className="flex items-center gap-2.5">
                                                   <div className="h-8 w-8 rounded-lg bg-background border flex items-center justify-center text-muted-foreground shrink-0 overflow-hidden">
                                                      <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(fullName)}`} alt={fullName} className="h-full w-full object-cover" />
                                                   </div>
                                                   <div className="min-w-0 flex-1">
                                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                                         <p className="font-black text-xs text-foreground truncate">
                                                            {fullName}
                                                         </p>
                                                         <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800">
                                                            {bookingStatus === "completed" ? "Fulfilled" : dIdx === 0 ? "Assigned" : "Co-Driver"}
                                                         </span>
                                                      </div>
                                                      <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                                                         First: <span className="font-semibold text-foreground">{firstName || "—"}</span> &bull; Last: <span className="font-semibold text-foreground">{lastName || "—"}</span>
                                                      </p>
                                                   </div>
                                                </div>
                                             </div>
                                          );
                                       })}
                                    </div>
                                 ) : (
                                    <div className="p-2.5 rounded-xl bg-muted/30 border border-border/60 flex items-center gap-2.5">
                                       <div className="h-8 w-8 rounded-lg bg-background border flex items-center justify-center text-muted-foreground shrink-0 overflow-hidden">
                                          <UserCircle2 className="h-5 w-5 text-muted-foreground/60" />
                                       </div>
                                       <div className="min-w-0 flex-1">
                                          <div className="flex flex-wrap items-center justify-between gap-1">
                                             <p className="font-bold text-xs text-foreground truncate">Driver Assignment</p>
                                             <span className={`text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded border ${
                                                bookingStatus === "completed"
                                                   ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                                   : isCancelledTrip
                                                      ? "bg-rose-50 text-rose-700 border-rose-200"
                                                      : itineraryComparison.isStartedOrCompleted
                                                         ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                                         : "bg-amber-50 text-amber-700 border-amber-200"
                                             }`}>
                                                {bookingStatus === "completed"
                                                   ? "Completed"
                                                   : isCancelledTrip
                                                      ? "Cancelled"
                                                      : itineraryComparison.isStartedOrCompleted
                                                         ? "On Duty"
                                                         : "Pending"}
                                             </span>
                                          </div>
                                          <p className="text-[10.5px] text-muted-foreground truncate mt-0.5">
                                             {isCancelledTrip
                                                ? "Cancelled prior to dispatch"
                                                : "Driver First & Last name displayed upon dispatch"}
                                          </p>
                                       </div>
                                    </div>
                                 )}
                              </CardContent>
                           </Card>
                        </div>

                        {/* RIGHT WORKSPACE (9 cols on xl, 8 cols on lg): Side-by-Side Map & Itinerary Comparison on Widescreen */}
                        <div className="lg:col-span-8 xl:col-span-9">
                           <Card className="rounded-2xl border border-border/80 shadow-xs overflow-hidden">
                              <CardHeader className="bg-muted/20 border-b border-border/60 px-4 py-2.5">
                                 <div className="flex flex-wrap items-center justify-between gap-2.5">
                                    <div className="flex items-center gap-2">
                                       <div className="h-7 w-7 rounded-lg bg-primary/10 flex items-center justify-center text-primary">
                                          <MapPin className="h-3.5 w-3.5" />
                                       </div>
                                       <div>
                                          <CardTitle className="font-black text-sm">Route &amp; Itinerary Schedule</CardTitle>
                                          <p className="text-[11px] text-muted-foreground">Interactive route map &amp; waypoint timing schedule</p>
                                       </div>
                                    </div>

                                    {/* Multi-Day Segment Switcher */}
                                    {isMultiDay && (
                                       <div className="flex items-center gap-1 bg-background p-0.5 rounded-xl border border-border/80 shadow-2xs">
                                          {booking.multiDayStore.map((day: any, dIdx: number) => (
                                             <Button
                                                key={dIdx}
                                                variant={activeDayIdx === dIdx ? "default" : "ghost"}
                                                size="sm"
                                                onClick={() => setActiveDayIdx(dIdx)}
                                                className={`h-6 px-2.5 text-[11px] font-bold rounded-lg cursor-pointer transition-all ${activeDayIdx === dIdx
                                                   ? 'bg-primary text-primary-foreground shadow-2xs'
                                                   : 'text-muted-foreground hover:text-foreground'
                                                   }`}
                                             >
                                                Day {dIdx + 1}
                                             </Button>
                                          ))}
                                       </div>
                                    )}
                                 </div>
                              </CardHeader>
                              <CardContent className="p-0">
                                 {/* Side-by-Side Split on Desktop (xl:grid-cols-12) so Map + Waypoints are Both Visible Above the Fold */}
                                 <div className="grid grid-cols-1 xl:grid-cols-12">
                                    {/* Map Pane (Left 5/12 on xl, Top on smaller screens) */}
                                    <div className="xl:col-span-5 h-60 sm:h-64 xl:h-auto xl:min-h-[430px] bg-slate-100 relative overflow-hidden border-b xl:border-b-0 xl:border-r border-border/70 z-10">
                                       <div className="absolute inset-0 z-10">
                                          <LiveMapWrapper
                                             pickup={{ coordinate: { lat: activePickupLoc.lat, lon: activePickupLoc.lng || activePickupLoc.lon }, name: activePickupName }}
                                             dropoff={{ coordinate: { lat: activeDropoffLoc.lat, lon: activeDropoffLoc.lng || activeDropoffLoc.lon }, name: activeDropoffName }}
                                             stops={activeStops}
                                             tripType={booking?.activityType?.toLowerCase() || 'shuttle'}
                                             pinsLocked={true}
                                             showRouteCard={false}
                                             countryCode={booking?.countryCode || 'ES'}
                                          />
                                       </div>
                                       {/* Floating stats badge on map */}
                                       <div className="absolute bottom-3 left-3 z-20 bg-background/92 backdrop-blur-md px-3 py-1 rounded-xl border border-border/80 shadow-sm flex items-center gap-2.5 text-[11px] font-bold">
                                          <span className="flex items-center gap-1 text-primary">
                                             <MapIcon className="h-3 w-3" />
                                             {booking.route.distance}
                                          </span>
                                          <span className="text-muted-foreground">&bull;</span>
                                          <span className="flex items-center gap-1 text-foreground">
                                             <Timer className="h-3 w-3" />
                                             {booking.route.duration}
                                          </span>
                                          <span className="text-muted-foreground">&bull;</span>
                                          <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                                             ⚡ Optimal
                                          </span>
                                       </div>
                                    </div>

                                    {/* Itinerary & Booked vs. Actual Comparison Pane (Right 7/12 on xl) */}
                                    <div className="xl:col-span-7 p-4 flex flex-col justify-between">
                                       <div>
                                          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/60">
                                             <div className="flex flex-wrap items-center gap-2">
                                                <h4 className="text-xs font-extrabold uppercase tracking-wider text-foreground/90 flex items-center gap-1.5">
                                                   <Navigation className="h-3.5 w-3.5 text-primary" />
                                                   <span>
                                                      {isMultiDay && activeRouteData?.dateStr
                                                         ? activeRouteData.dateStr.replace(/^(Day \d+) • \1$/, "$1")
                                                         : itineraryComparison.isCompleted
                                                            ? "Booked vs. Actual Itinerary"
                                                            : itineraryComparison.isStartedOrCompleted
                                                               ? "Live vs. Booked Itinerary"
                                                               : "Estimated / Booked Stops"}
                                                   </span>
                                                </h4>
                                                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-muted/60 border border-border/70 text-muted-foreground">
                                                   {activeStops.length + 2} Waypoints{activeStops.length > 0 ? ` (${activeStops.length} ${activeStops.length === 1 ? "Stop" : "Stops"})` : ""}
                                                </span>
                                             </div>

                                             <div className="flex flex-wrap items-center gap-1.5">
                                                {itineraryComparison.isStartedOrCompleted && (
                                                   <div className="inline-flex items-center p-0.5 rounded-xl border border-border/80 bg-muted/40">
                                                      {(
                                                         [
                                                            { key: "compare", label: "Compare Both" },
                                                            { key: "booked", label: "Booked" },
                                                            { key: "actual", label: "Actual" },
                                                         ] as const
                                                      ).map((opt) => (
                                                         <button
                                                            key={opt.key}
                                                            type="button"
                                                            onClick={() => setItineraryViewMode(opt.key)}
                                                            className={`px-2 py-0.5 rounded-lg text-[10px] font-extrabold transition-all cursor-pointer ${
                                                               itineraryViewMode === opt.key
                                                                  ? "bg-background text-foreground shadow-2xs border border-border/60"
                                                                  : "text-muted-foreground hover:text-foreground"
                                                            }`}
                                                         >
                                                            {opt.label}
                                                         </button>
                                                      ))}
                                                   </div>
                                                )}

                                                {activeStops.length >= 2 && (
                                                   <button
                                                      type="button"
                                                      onClick={() => setIsItineraryCollapsed((prev) => !prev)}
                                                      className="text-[10px] font-bold px-2 py-0.5 rounded-lg border bg-background hover:bg-muted/50 text-foreground transition-colors cursor-pointer"
                                                   >
                                                      {isItineraryCollapsed ? `Show All ${activeStops.length + 2}` : "Compact"}
                                                   </button>
                                                )}
                                             </div>
                                          </div>

                                          {/* Booked vs. Actual Timing & SLA Variance Summary Strip */}
                                          {itineraryComparison.isStartedOrCompleted && (
                                             <div className="mb-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
                                                <div className="rounded-xl border border-border/70 bg-muted/25 px-2.5 py-2">
                                                   <span className="text-[9px] font-black uppercase tracking-wider text-muted-foreground block">
                                                      Booked Schedule
                                                   </span>
                                                   <p className="text-[11.5px] font-mono font-extrabold text-foreground mt-0.5">
                                                      {itineraryComparison.bookedStartIso
                                                         ? new Date(itineraryComparison.bookedStartIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                                         : "—"}
                                                      {" → "}
                                                      {itineraryComparison.bookedEndIso
                                                         ? new Date(itineraryComparison.bookedEndIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                                         : "—"}
                                                   </p>
                                                   <p className="text-[9.5px] font-semibold text-muted-foreground mt-0.5 truncate">
                                                      {itineraryComparison.bookedStartIso
                                                         ? new Date(itineraryComparison.bookedStartIso).toLocaleDateString([], { month: "short", day: "numeric" })
                                                         : "Scheduled"}
                                                      {itineraryComparison.bookedDurationMinutes !== null
                                                         ? ` • ${formatMinutesHuman(itineraryComparison.bookedDurationMinutes)}`
                                                         : ""}
                                                   </p>
                                                </div>

                                                <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 px-2.5 py-2">
                                                   <span className="text-[9px] font-black uppercase tracking-wider text-emerald-700 dark:text-emerald-400 block">
                                                      Actual Execution
                                                   </span>
                                                   <p className="text-[11.5px] font-mono font-extrabold text-foreground mt-0.5">
                                                      {itineraryComparison.actualStartIso
                                                         ? new Date(itineraryComparison.actualStartIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                                         : "Not logged"}
                                                      {" → "}
                                                      {itineraryComparison.actualEndIso
                                                         ? new Date(itineraryComparison.actualEndIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                                         : itineraryComparison.isCompleted
                                                            ? "Not logged"
                                                            : "In progress"}
                                                   </p>
                                                   <p className="text-[9.5px] font-semibold text-muted-foreground mt-0.5 truncate">
                                                      {itineraryComparison.actualDurationMinutes !== null
                                                         ? `Span: ${formatMinutesHuman(itineraryComparison.actualDurationMinutes)}`
                                                         : itineraryComparison.actualStartSource || "Verified log"}
                                                   </p>
                                                </div>

                                                {(() => {
                                                   const startDelta = formatVarianceDelta(itineraryComparison.startVarianceMinutes, "start");
                                                   return (
                                                      <div className="rounded-xl border border-border/70 bg-background px-2.5 py-2 flex flex-col justify-between">
                                                         <span className="text-[9px] font-black uppercase tracking-wider text-muted-foreground block">
                                                            Pickup Variance
                                                         </span>
                                                         <div className="mt-0.5">
                                                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${getVarianceBadgeClasses(startDelta.tone)}`}>
                                                               {startDelta.badge}
                                                            </span>
                                                         </div>
                                                         <p className="text-[9.5px] text-muted-foreground mt-0.5 truncate">
                                                            {itineraryComparison.actualStartSource || "Pickup Δ"}
                                                         </p>
                                                      </div>
                                                   );
                                                })()}

                                                {(() => {
                                                   const endDelta = formatVarianceDelta(
                                                      itineraryComparison.isCompleted
                                                         ? itineraryComparison.endVarianceMinutes
                                                         : itineraryComparison.durationVarianceMinutes,
                                                      itineraryComparison.isCompleted ? "end" : "duration"
                                                   );
                                                   const durDelta = formatVarianceDelta(itineraryComparison.durationVarianceMinutes, "duration");
                                                   return (
                                                      <div className="rounded-xl border border-border/70 bg-background px-2.5 py-2 flex flex-col justify-between">
                                                         <span className="text-[9px] font-black uppercase tracking-wider text-muted-foreground block">
                                                            {itineraryComparison.isCompleted ? "Finish & Span Δ" : "Live Schedule Δ"}
                                                         </span>
                                                         <div className="mt-0.5">
                                                            <span className={`inline-flex items-center px-1.5 py-0.5 rounded border text-[10px] font-extrabold ${getVarianceBadgeClasses(endDelta.tone)}`}>
                                                               {itineraryComparison.isCompleted ? endDelta.badge : "Active"}
                                                            </span>
                                                         </div>
                                                         <p className="text-[9.5px] text-muted-foreground mt-0.5 truncate">
                                                            {itineraryComparison.durationVarianceMinutes !== null
                                                               ? `Span: ${durDelta.badge}`
                                                               : "SLA review"}
                                                         </p>
                                                      </div>
                                                   );
                                                })()}
                                             </div>
                                          )}

                                          {(() => {
                                             const effectiveMode = itineraryComparison.isStartedOrCompleted ? itineraryViewMode : "booked";
                                             const waypoints = itineraryComparison.waypoints;

                                             return (
                                                <div className="max-h-[340px] overflow-y-auto pr-1 divide-y divide-border/40">
                                                   {effectiveMode === "compare" && (
                                                      <div className="hidden sm:grid sm:grid-cols-12 gap-2 px-1.5 pb-1.5 text-[9.5px] font-black uppercase tracking-widest text-muted-foreground">
                                                         <div className="sm:col-span-6">Waypoint &amp; Location</div>
                                                         <div className="sm:col-span-2 text-right">Booked</div>
                                                         <div className="sm:col-span-2 text-right">Actual</div>
                                                         <div className="sm:col-span-2 text-right">Variance (Δ)</div>
                                                      </div>
                                                   )}

                                                   {waypoints.map((wp, wIdx) => {
                                                      if (isItineraryCollapsed && wp.role === "stop") {
                                                         if (wp.stopIndex === 0) {
                                                            return (
                                                               <div key="collapsed-stops-pill" className="py-2 pl-8">
                                                                  <button
                                                                     type="button"
                                                                     onClick={() => setIsItineraryCollapsed(false)}
                                                                     className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 text-[11px] font-bold text-indigo-900 cursor-pointer transition-colors"
                                                                  >
                                                                     <span>+ {activeStops.length} intermediate {activeStops.length === 1 ? "stop" : "stops"} hidden</span>
                                                                     <span className="underline">Expand</span>
                                                                  </button>
                                                               </div>
                                                            );
                                                         }
                                                         return null;
                                                      }

                                                      const circleClass =
                                                         wp.role === "pickup"
                                                            ? "bg-emerald-600 text-white ring-4 ring-emerald-500/20"
                                                            : wp.role === "dropoff"
                                                               ? "bg-primary text-primary-foreground ring-4 ring-primary/20"
                                                               : "bg-indigo-600 text-white ring-4 ring-indigo-500/15";

                                                      const rolePillClass =
                                                         wp.role === "pickup"
                                                            ? "text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800"
                                                            : wp.role === "dropoff"
                                                               ? "text-primary bg-primary/10 border-primary/20"
                                                               : "text-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 border-indigo-200 dark:border-indigo-800";

                                                      const bookedTimeStr = wp.bookedTimeIso
                                                         ? `${wp.isBookedTimeEstimated ? "~" : ""}${new Date(wp.bookedTimeIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                                                         : "—";
                                                      const bookedDateStr = wp.bookedTimeIso
                                                         ? new Date(wp.bookedTimeIso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
                                                         : "";

                                                      const actualTimeStr = wp.primaryActualIso
                                                         ? new Date(wp.primaryActualIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                                                         : "Not logged";
                                                      const actualDateStr = wp.primaryActualIso
                                                         ? new Date(wp.primaryActualIso).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" })
                                                         : wp.role === "stop"
                                                            ? "No check-in"
                                                            : itineraryComparison.isCompleted
                                                               ? "No telemetry"
                                                               : "Pending";

                                                      return (
                                                         <div
                                                            key={`${wp.role}-${wIdx}`}
                                                            title={wp.fullAddress}
                                                            className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center py-2 px-1.5 rounded-xl hover:bg-muted/30 transition-colors"
                                                         >
                                                            <div className={`${effectiveMode === "compare" ? "sm:col-span-6" : "sm:col-span-8"} flex items-start gap-2 min-w-0`}>
                                                               <div className="flex flex-col items-center shrink-0 pt-0.5">
                                                                  <span className={`h-5 w-5 rounded-full text-[10px] font-black flex items-center justify-center ${circleClass}`}>
                                                                     {wp.stepNumber}
                                                                  </span>
                                                               </div>
                                                               <div className="min-w-0 flex-1">
                                                                  <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                                                                     <span className={`px-1.5 py-0.2 text-[9px] font-extrabold uppercase tracking-wider border rounded ${rolePillClass}`}>
                                                                        {wp.roleLabel}
                                                                     </span>
                                                                     {wp.role === "stop" && wp.bookedWaitMinutes > 0 && (
                                                                        <span className="text-[9.5px] font-semibold text-slate-600 bg-slate-100 dark:bg-slate-800 dark:text-slate-300 px-1.5 py-0.2 rounded">
                                                                           ⏱ {formatSmartWaitDuration(wp.bookedWaitMinutes)}
                                                                           {wp.actualWaitMinutes !== null ? ` • Act: ${formatMinutesHuman(wp.actualWaitMinutes)}` : ""}
                                                                        </span>
                                                                     )}
                                                                     <a
                                                                        href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(wp.fullAddress)}`}
                                                                        target="_blank"
                                                                        rel="noopener noreferrer"
                                                                        className="text-[10px] text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-0.5"
                                                                     >
                                                                        <span>Map</span>
                                                                        <ExternalLink className="h-2.5 w-2.5" />
                                                                     </a>
                                                                  </div>
                                                                  <p className="font-bold text-xs text-foreground leading-snug truncate">{wp.headline}</p>
                                                                  {wp.subline && (
                                                                     <p className="text-[10.5px] text-muted-foreground leading-tight truncate">{wp.subline}</p>
                                                                  )}
                                                               </div>
                                                            </div>

                                                            {effectiveMode === "compare" ? (
                                                               <div className="sm:col-span-6 grid grid-cols-3 gap-1.5 items-center pl-7 sm:pl-0">
                                                                  <div className="sm:text-right px-2 py-1 rounded-lg bg-muted/25 border border-border/50">
                                                                     <span className="sm:hidden text-[9px] font-extrabold uppercase text-muted-foreground block">Booked</span>
                                                                     <span className="text-[11px] font-mono font-bold text-foreground tabular-nums block leading-tight">
                                                                        {bookedTimeStr}
                                                                     </span>
                                                                     {bookedDateStr && (
                                                                        <span className="text-[9px] text-muted-foreground block leading-tight">
                                                                           {bookedDateStr}
                                                                        </span>
                                                                     )}
                                                                  </div>

                                                                  <div className={`sm:text-right px-2 py-1 rounded-lg border ${
                                                                     wp.primaryActualIso
                                                                        ? "bg-emerald-50/40 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-900/50"
                                                                        : "bg-muted/15 border-dashed border-border/60"
                                                                  }`}>
                                                                     <span className="sm:hidden text-[9px] font-extrabold uppercase text-muted-foreground block">Actual</span>
                                                                     <span className={`text-[11px] font-mono font-extrabold tabular-nums block leading-tight ${
                                                                        wp.primaryActualIso ? "text-foreground" : "text-muted-foreground"
                                                                     }`}>
                                                                        {actualTimeStr}
                                                                     </span>
                                                                     <span className="text-[9px] text-muted-foreground block leading-tight truncate">
                                                                        {wp.actualArrivedIso && wp.actualDepartedIso && wp.role === "stop"
                                                                           ? `Dep ${new Date(wp.actualDepartedIso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                                                                           : actualDateStr}
                                                                     </span>
                                                                  </div>

                                                                  <div className="flex sm:justify-end">
                                                                     <span className={`inline-flex items-center justify-center px-2 py-1 rounded-lg border text-[9.5px] font-extrabold text-center leading-tight ${getVarianceBadgeClasses(wp.varianceTone)}`}>
                                                                        {wp.varianceBadge}
                                                                     </span>
                                                                  </div>
                                                               </div>
                                                            ) : effectiveMode === "actual" ? (
                                                               <div className="sm:col-span-4 flex sm:justify-end pl-7 sm:pl-0">
                                                                  <div className="inline-flex sm:flex-col sm:items-end items-center gap-2 sm:gap-0 px-2.5 py-1 rounded-lg bg-emerald-50/40 dark:bg-emerald-950/20 border border-emerald-200/70 dark:border-emerald-900/50">
                                                                     <span className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                                                                        {wp.role === "pickup" ? "Actual Start" : wp.role === "dropoff" ? "Actual Finish" : "Actual Stop"}
                                                                     </span>
                                                                     <span className="text-xs font-mono font-extrabold text-foreground tabular-nums leading-tight">
                                                                        {actualTimeStr}
                                                                     </span>
                                                                     <span className="text-[9.5px] font-medium text-muted-foreground leading-tight">
                                                                        {actualDateStr}
                                                                     </span>
                                                                  </div>
                                                               </div>
                                                            ) : (
                                                               <div className="sm:col-span-4 flex sm:justify-end pl-7 sm:pl-0">
                                                                  <div className="inline-flex sm:flex-col sm:items-end items-center gap-2 sm:gap-0 px-2.5 py-1 rounded-lg bg-muted/30 border border-border/60">
                                                                     <span className="text-[9px] font-extrabold uppercase tracking-wider text-muted-foreground">
                                                                        {wp.role === "pickup" ? "Booked Departure" : wp.role === "dropoff" ? "Booked Arrival" : "Est. Stop"}
                                                                     </span>
                                                                     <span className="text-xs font-mono font-extrabold text-primary tabular-nums leading-tight">
                                                                        {bookedTimeStr}
                                                                     </span>
                                                                     {bookedDateStr && wp.role !== "stop" && (
                                                                        <span className="text-[9.5px] font-medium text-muted-foreground leading-tight">
                                                                           {bookedDateStr}
                                                                        </span>
                                                                     )}
                                                                  </div>
                                                               </div>
                                                            )}
                                                         </div>
                                                      );
                                                   })}
                                                </div>
                                             );
                                          })()}
                                       </div>

                                       {/* Compact Trip Estimations Footer Strip */}
                                       <div className="mt-3 pt-2.5 border-t border-border/60">
                                          <div className="grid grid-cols-3 gap-2">
                                             <div className="bg-muted/30 border border-border/60 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                                <div>
                                                   <p className="text-[9px] font-extrabold uppercase text-muted-foreground tracking-wider">Distance</p>
                                                   <p className="text-xs font-black text-foreground">{booking.route.distance}</p>
                                                </div>
                                                <MapIcon className="h-3.5 w-3.5 text-primary shrink-0" />
                                             </div>
                                             <div className="bg-muted/30 border border-border/60 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                                <div>
                                                   <p className="text-[9px] font-extrabold uppercase text-muted-foreground tracking-wider">Driving Time</p>
                                                   <p className="text-xs font-black text-foreground">{booking.route.duration}</p>
                                                </div>
                                                <Timer className="h-3.5 w-3.5 text-blue-500 shrink-0" />
                                             </div>
                                             <div className="bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/60 rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2">
                                                <div>
                                                   <p className="text-[9px] font-extrabold uppercase text-emerald-700 dark:text-emerald-400 tracking-wider">Route Health</p>
                                                   <p className="text-xs font-black text-emerald-700 dark:text-emerald-400">Optimal</p>
                                                </div>
                                                <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                                             </div>
                                          </div>
                                       </div>
                                    </div>
                                 </div>
                              </CardContent>
                           </Card>
                        </div>
                     </div>
                  </TabsContent>

                  {/* 5. OPERATIONS & TRACKING TAB (New) */}
                  <TabsContent value="operations" className="mt-6 space-y-6">
                     {isMissed && (
                        <div className="bg-amber-500/10 border border-amber-500/20 rounded-xl p-4 flex items-start gap-3 animate-in fade-in slide-in-from-top-2">
                           <div className="h-8 w-8 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                              <Clock className="h-4 w-4 text-amber-600" />
                           </div>
                           <div>
                              <h4 className="text-sm font-black text-amber-900 tracking-tight uppercase">Chauffeur Dispatch In Progress</h4>
                              <p className="text-xs text-amber-800/90 mt-1 font-medium leading-relaxed">
                                 Your booking is confirmed and our operations desk is coordinating chauffeur assignment for your departure. If you require immediate schedule modifications or special assistance, our concierge team is available 24/7.
                              </p>
                           </div>
                        </div>
                     )}
                     <div className="grid lg:grid-cols-3 gap-6">
                        {/* Live Tracking Map Component */}
                        <div className="lg:col-span-2 space-y-6">
                           <Card className="border-2 shadow-sm overflow-hidden flex flex-col h-full min-h-[500px] relative">
                              <CardHeader className="bg-muted/30 border-b pb-4 shrink-0 absolute top-0 left-0 right-0 z-20 bg-background/80 backdrop-blur-sm shadow-sm pointer-events-none">
                                 <div className="flex items-center justify-between pointer-events-auto">
                                    <div>
                                       <CardTitle className="flex items-center gap-2">
                                          <Activity className="h-5 w-5 text-primary" /> Live Dispatch Tracking
                                       </CardTitle>
                                       <CardDescription className="pt-1">Real-time telemetry and schedule adherence.</CardDescription>
                                    </div>
                                    {isMultiDay && (
                                       <div className="flex items-center gap-1 bg-background border rounded-lg p-0.5 shadow-sm">
                                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setActiveDayIdx(p => Math.max(0, p - 1))} disabled={activeDayIdx === 0}>
                                             <ChevronLeft className="h-4 w-4" />
                                          </Button>
                                          <span className="text-[10px] font-black px-1 uppercase tracking-widest text-muted-foreground whitespace-nowrap">Day {activeDayIdx + 1} of {booking.multiDayStore.length}</span>
                                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setActiveDayIdx(p => Math.min(booking.multiDayStore.length - 1, p + 1))} disabled={activeDayIdx === booking.multiDayStore.length - 1}>
                                             <ChevronRight className="h-4 w-4" />
                                          </Button>
                                       </div>
                                    )}
                                 </div>
                              </CardHeader>
                              <CardContent className="p-0 flex-1 relative bg-slate-100 flex items-center justify-center">
                                 <div className="absolute inset-0 z-10 text-xl pointer-events-none">
                                    <LiveMapWrapper
                                       pickup={{ coordinate: { lat: activePickupLoc.lat, lon: activePickupLoc.lng || activePickupLoc.lon }, name: activePickupName }}
                                       dropoff={{ coordinate: { lat: activeDropoffLoc.lat, lon: activeDropoffLoc.lng || activeDropoffLoc.lon }, name: activeDropoffName }}
                                       stops={activeStops}
                                       tripType={booking?.activityType?.toLowerCase() || 'shuttle'}
                                       pinsLocked={true}
                                       showRouteCard={false}
                                       countryCode={booking?.countryCode || 'ES'}
                                    />
                                 </div>

                                 {/* Overlay for Upcoming / Completed Bookings ONLY (Not Active) */}
                                 {bookingStatus === "completed" ? (
                                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 w-full max-w-[90%] md:max-w-sm px-2">
                                       <div className="bg-background/95 backdrop-blur shadow-2xl rounded-2xl p-5 border-2 text-center pointer-events-auto animate-in slide-in-from-bottom duration-500">
                                          <div className="h-10 w-10 bg-emerald-50 rounded-full flex items-center justify-center mx-auto mb-3 border border-emerald-500/30">
                                             <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                                          </div>
                                          <h3 className="text-[14px] font-black tracking-tight text-foreground">Trip Completed</h3>
                                          <p className="text-[11px] text-muted-foreground mt-1 font-medium leading-relaxed">
                                             This trip was successfully completed.
                                          </p>
                                          <Button variant="outline" size="sm" className="mt-4 w-full gap-2 rounded-lg font-bold">
                                             <History className="h-3.5 w-3.5" />
                                             Replay Route
                                          </Button>
                                       </div>
                                    </div>
                                 ) : !['en_route', 'in_progress'].includes(bookingStatus) ? (
                                    <div className="absolute bottom-6 left-1/2 -translate-x-1/2 z-20 w-full max-w-[90%] md:max-w-sm px-2">
                                       <div className="bg-background/95 backdrop-blur shadow-2xl rounded-2xl p-5 border-2 text-center pointer-events-auto animate-in slide-in-from-bottom duration-500">
                                          <div className="h-10 w-10 bg-amber-50 rounded-full flex items-center justify-center mx-auto mb-3 border border-amber-500/30">
                                             <Activity className="h-5 w-5 text-amber-600 animate-pulse" />
                                          </div>
                                          <h3 className="text-[14px] font-black tracking-tight text-foreground">Booking Not Yet Active</h3>
                                          <p className="text-[11px] text-muted-foreground mt-1 font-medium leading-relaxed">
                                             Live tracking location data will appear here <strong className="text-foreground">2 hours</strong> prior to the scheduled pickup time.
                                          </p>
                                       </div>
                                    </div>
                                 ) : null}
                              </CardContent>
                           </Card>

                           {/* Active Trip Progress Card (Rendered below map for Active trips) */}
                           {['en_route', 'in_progress'].includes(bookingStatus) && (
                              <Card className="border-2 shadow-sm animate-in fade-in slide-in-from-bottom-4 duration-500">
                                 <div className="bg-background rounded-xl p-4 border-transparent flex flex-col gap-2">
                                    <div className="flex items-center justify-between">
                                       <div className="flex items-center gap-3">
                                          <div className="h-10 w-10 bg-indigo-50 rounded-xl flex items-center justify-center border border-indigo-100 shrink-0">
                                             <Activity className="h-5 w-5 text-indigo-600 animate-pulse" />
                                          </div>
                                          <div>
                                             <h3 className="text-[13px] font-black tracking-tight text-foreground uppercase">Active Trip Progress</h3>
                                             <div className="flex items-center gap-1 mt-0.5">
                                                <Navigation className="h-3 w-3 text-indigo-600 fill-indigo-600" />
                                                <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-wider">On Schedule</span>
                                             </div>
                                          </div>
                                       </div>
                                       <div className="flex items-center gap-4">
                                          <div className="text-right hidden sm:block">
                                             <p className="text-[9px] font-black uppercase tracking-widest text-muted-foreground mb-0.5">Est. Completion</p>
                                             <p className="text-sm font-black text-foreground">{new Date(booking.schedule.end).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</p>
                                          </div>
                                          <div className="h-8 w-px bg-border hidden sm:block"></div>
                                          <Button variant="outline" size="sm" className="gap-2 rounded-lg font-bold border-indigo-100 hover:bg-slate-50 bg-white shadow-sm">
                                             <History className="h-3.5 w-3.5" />
                                             Replay Route
                                          </Button>
                                       </div>
                                    </div>

                                    <div className="bg-slate-50 rounded-xl p-3 border border-slate-100 mt-2">
                                       <div className="relative pt-1 pb-2">
                                          <div className="absolute top-1/2 left-0 right-0 h-2 bg-muted rounded-full -translate-y-1/2 overflow-hidden border">
                                             <div className="h-full bg-indigo-600 w-[65%] rounded-full relative">
                                                <div className="absolute inset-0 bg-white/20 animate-pulse"></div>
                                             </div>
                                          </div>
                                          <div className="absolute top-1/2 left-[65%] h-3.5 w-3.5 bg-indigo-600 border-2 border-white rounded-full shadow-md -translate-x-1/2 -translate-y-1/2 ring-2 ring-indigo-600/20"></div>
                                       </div>

                                       <div className="flex flex-col sm:flex-row sm:items-center justify-between mt-2 gap-2 sm:gap-0">
                                          <div>
                                             <div className="flex items-center gap-2 mb-0.5">
                                                <div className="h-2 w-2 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50"></div>
                                                <p className="text-[9px] font-black uppercase text-slate-500 tracking-widest">Origin Departure</p>
                                             </div>
                                             <div className="flex items-center gap-3">
                                                <span className="text-sm font-black text-slate-900">{new Date(booking.schedule.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                <span className="text-[10px] font-bold text-slate-400">Sch: {new Date(booking.schedule.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                             </div>
                                          </div>

                                          <div className="sm:text-right border-t sm:border-t-0 sm:border-l border-slate-200 pt-2 sm:pt-0 sm:pl-4">
                                             <div className="flex items-center sm:justify-end gap-2 mb-0.5">
                                                <span className="relative flex h-2 w-2">
                                                   <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-amber-400 opacity-75"></span>
                                                   <span className="relative inline-flex rounded-full h-2 w-2 bg-amber-500 shadow-sm shadow-amber-500/50"></span>
                                                </span>
                                                <p className="text-[9px] font-black uppercase text-slate-500 tracking-widest">Next Stop (Pickup)</p>
                                             </div>
                                             <div className="flex items-center sm:justify-end gap-3">
                                                <span className="text-[10px] font-bold text-slate-400">Sch: {new Date(booking.schedule.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                                <span className="text-sm font-black text-slate-900">{new Date(booking.schedule.start).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                                             </div>
                                          </div>
                                       </div>
                                    </div>
                                 </div>
                              </Card>
                           )}

                        </div>

                        {/* Assignments Column */}
                        <div className="space-y-6">
                           <Card className="border-2 shadow-sm">
                              <CardHeader className="bg-muted/30 border-b pb-4">
                                 <div className="flex items-center justify-between">
                                    <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Assignments</CardTitle>
                                    <Badge variant="outline" className="bg-background">
                                       {primaryVehicle ? `${totalAssetsAssigned} of ${requiredAssetsCount} Assigned` : 'Pending Dispatch'}
                                    </Badge>
                                 </div>
                                 <CardDescription className="pt-2">Resources allocated to fulfill this booking request.</CardDescription>
                              </CardHeader>
                              <CardContent className="p-4 space-y-4">
                                 {/* Vehicle Block */}
                                 <div className="p-3 border rounded-xl hover:border-primary/50 hover:bg-primary/5 transition-colors group relative space-y-2.5">
                                    <div className="flex items-center justify-between">
                                       <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">
                                          {primaryVehicle ? 'Primary Assigned Vehicle' : 'Booked Fleet Category'}
                                       </p>
                                       <Badge variant={primaryVehicle ? "secondary" : "outline"} className="font-mono font-black text-[9.5px] px-1.5 border">
                                          {primaryVehicle ? (primaryVehicle.plateNumber || primaryVehicle.license_plate || 'Pending Plate') : 'Reserved Fleet'}
                                       </Badge>
                                    </div>
                                    <div className="flex items-start justify-between gap-2">
                                       <div className="flex items-center gap-3 min-w-0">
                                          <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center text-primary shrink-0">
                                             <Bus className="h-5 w-5" />
                                          </div>
                                          <div className="min-w-0">
                                             <p className="font-bold text-sm truncate">
                                                {primaryVehicle
                                                   ? `${primaryVehicle.make} ${primaryVehicle.model}`
                                                   : (booking?.option?.label || `${booking?.vehicles || 1} × ${booking?.vehicleType || 'Van'}`)}
                                             </p>
                                             <p className="text-xs text-muted-foreground truncate">
                                                {primaryVehicle
                                                   ? `Serie: ${primaryVehicle.serie || primaryVehicle.series || 'Standard'} • ${primaryVehicle.capacity || primaryVehicle.pax_capacity || booking?.totalPax || 0} Pax Capacity`
                                                   : `${booking?.vehicleType || 'Van'} • ${booking?.totalPax || 0} Pax Capacity`}
                                             </p>
                                          </div>
                                       </div>
                                       <div className="text-right shrink-0">
                                          <p className="text-[9px] font-black text-muted-foreground uppercase tracking-wider mb-0.5">Capacity</p>
                                          <Badge variant="outline" className="text-xs px-1.5 py-0 font-bold">
                                             {primaryVehicle?.capacity || primaryVehicle?.pax_capacity || booking?.totalPax || 0} Pax
                                          </Badge>
                                       </div>
                                    </div>
                                    {primaryVehicle && (
                                       <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 pt-1 border-t border-border/50 text-[10.5px]">
                                          <div>
                                             <span className="block text-[8.5px] font-black uppercase text-muted-foreground">Make</span>
                                             <span className="font-bold text-foreground">{primaryVehicle.make}</span>
                                          </div>
                                          <div>
                                             <span className="block text-[8.5px] font-black uppercase text-muted-foreground">Model</span>
                                             <span className="font-bold text-foreground">{primaryVehicle.model}</span>
                                          </div>
                                          <div>
                                             <span className="block text-[8.5px] font-black uppercase text-muted-foreground">Serie</span>
                                             <span className="font-bold text-foreground">{primaryVehicle.serie || primaryVehicle.series || 'Standard'}</span>
                                          </div>
                                          <div>
                                             <span className="block text-[8.5px] font-black uppercase text-muted-foreground">Plate Number</span>
                                             <span className="font-mono font-bold text-foreground">{primaryVehicle.plateNumber || primaryVehicle.license_plate}</span>
                                          </div>
                                          <div>
                                             <span className="block text-[8.5px] font-black uppercase text-muted-foreground">Capacity</span>
                                             <span className="font-bold text-foreground">{primaryVehicle.capacity || primaryVehicle.pax_capacity || booking?.totalPax || 0} Pax</span>
                                          </div>
                                       </div>
                                    )}
                                 </div>

                                 {/* Driver Block */}
                                 <div className="p-3 border rounded-xl hover:border-emerald-500/50 hover:bg-emerald-50/50 transition-colors group relative space-y-2.5">
                                    <div className="flex items-center justify-between">
                                       <p className="text-[10px] font-black uppercase text-muted-foreground tracking-widest">
                                          {primaryDriver ? 'Primary Assigned Driver' : 'Driver Assignment'}
                                       </p>
                                       <Badge variant="outline" className={`text-[9px] px-1.5 border ${primaryDriver ? 'border-emerald-200 text-emerald-700 bg-emerald-50' : 'border-amber-200 text-amber-700 bg-amber-50'}`}>
                                          {primaryDriver ? 'Assigned' : 'Awaiting Assignment'}
                                       </Badge>
                                    </div>
                                    <div className="flex items-start justify-between">
                                       <div className="flex items-center gap-3">
                                          <div className="h-10 w-10 rounded-full bg-muted border overflow-hidden relative shrink-0">
                                             <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(primaryDriver?.fullName || primaryDriver?.firstName || primaryDriver?.first_name || 'Driver')}`} alt="Avatar" className="object-cover h-full w-full" />
                                          </div>
                                          <div>
                                             <p className="font-bold text-sm">
                                                {primaryDriver
                                                   ? (primaryDriver.fullName || `${primaryDriver.firstName || primaryDriver.first_name || ''} ${primaryDriver.lastName || primaryDriver.last_name || ''}`.trim())
                                                   : 'Driver to be dispatched'}
                                             </p>
                                             <p className="text-xs text-muted-foreground">
                                                {primaryDriver ? (
                                                   <span className="inline-flex items-center gap-1.5 flex-wrap">
                                                      <span>First Name: <strong className="text-foreground">{primaryDriver.firstName || primaryDriver.first_name || '—'}</strong></span>
                                                      <span>•</span>
                                                      <span>Last Name: <strong className="text-foreground">{primaryDriver.lastName || primaryDriver.last_name || '—'}</strong></span>
                                                      <span>•</span>
                                                      <span className="text-emerald-600 font-semibold">Connected via Trip Chat</span>
                                                   </span>
                                                ) : (
                                                   'Assigned chauffeur connects via Trip Chat prior to departure'
                                                )}
                                             </p>
                                          </div>
                                       </div>
                                    </div>
                                 </div>

                                 {/* Secondary Vehicles Block */}
                                 {secondaryVehicles.map((rawVeh, idx) => {
                                    const vehicle = normalizeAssignedVehicle(rawVeh, booking?.totalPax, booking?.vehicleType) || rawVeh;
                                    return (
                                       <div key={`sv-${idx}`} className="p-3 border rounded-xl border-amber-200 bg-amber-50/20 hover:bg-amber-50/50 transition-colors relative space-y-2">
                                          <div className="flex items-center justify-between">
                                             <p className="text-[10px] font-black uppercase text-amber-700 tracking-widest">Assigned Vehicle #{idx + 2}</p>
                                             <Badge variant="secondary" className="font-mono font-black text-[9.5px] px-1.5 border bg-white">
                                                {vehicle.plateNumber || vehicle.license_plate || 'Assigned'}
                                             </Badge>
                                          </div>
                                          <div className="flex items-center gap-3">
                                             <div className="h-10 w-10 rounded-lg bg-white border flex items-center justify-center text-slate-500 shrink-0">
                                                <Bus className="h-5 w-5" />
                                             </div>
                                             <div className="min-w-0">
                                                <p className="font-bold text-sm text-slate-800">{vehicle.make} {vehicle.model}</p>
                                                <p className="text-xs text-muted-foreground">
                                                   Serie: {vehicle.serie || vehicle.series || 'Standard'} • Plate: {vehicle.plateNumber || vehicle.license_plate} • {vehicle.capacity || vehicle.pax_capacity || 0} Pax
                                                </p>
                                             </div>
                                          </div>
                                       </div>
                                    );
                                 })}

                                 {/* Secondary Drivers Block */}
                                 {secondaryDrivers.map((rawDrv, idx) => {
                                    const driver = normalizeAssignedDriver(rawDrv) || rawDrv;
                                    const firstName = driver.firstName || driver.first_name || "";
                                    const lastName = driver.lastName || driver.last_name || "";
                                    const fullName = driver.fullName || `${firstName} ${lastName}`.trim();
                                    return (
                                       <div key={`sd-${idx}`} className="p-3 border rounded-xl border-amber-200 bg-amber-50/20 hover:bg-amber-50/50 transition-colors relative">
                                          <div className="flex items-center justify-between mb-2">
                                             <p className="text-[10px] font-black uppercase text-amber-700 tracking-widest">Assigned Driver #{idx + 2} · Co-Driver</p>
                                             <Badge variant="outline" className="text-[9px] px-1.5 border-amber-200 text-amber-700 bg-white">Assigned</Badge>
                                          </div>
                                          <div className="flex items-center gap-3">
                                             <div className="h-10 w-10 rounded-full bg-muted border overflow-hidden relative shrink-0">
                                                <img src={`https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(fullName || 'Driver')}`} alt="Avatar" className="object-cover h-full w-full opacity-80" />
                                             </div>
                                             <div>
                                                <p className="font-bold text-sm text-slate-800">{fullName}</p>
                                                <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap mt-0.5">
                                                   <span>First: <strong className="text-slate-800">{firstName || '—'}</strong></span>
                                                   <span>•</span>
                                                   <span>Last: <strong className="text-slate-800">{lastName || '—'}</strong></span>
                                                   <span>•</span>
                                                   <span className="text-emerald-600 font-semibold">Connected via Trip Chat</span>
                                                </div>
                                             </div>
                                          </div>
                                       </div>
                                    );
                                 })}

                                 <div className="flex gap-3">


                                 </div>
                              </CardContent>
                           </Card>
                        </div>
                     </div>
                  </TabsContent>

                  {/* 6. UNIFIED TRIP CHAT & 1-ON-1 SUPPORT WORKSPACE (KEEP-MOUNTED SO ACTIVE VOIP CALLS NEVER DROP ON TAB SWITCH) */}
                  <TabsContent
                     value="client_comm"
                     keepMounted
                     className={activeTab !== "client_comm" ? "hidden" : "mt-6"}
                  >
                     <TripLiveChatPanel
                        bookingId={booking.id || decodedId}
                        bookingRef={booking.ref}
                        portal="client"
                        pickupLocation={booking.route?.pickup}
                        dropoffLocation={booking.route?.destination}
                        driverName={primaryDriver ? (primaryDriver.fullName || `${primaryDriver.firstName || primaryDriver.first_name || ''} ${primaryDriver.lastName || primaryDriver.last_name || ''}`.trim()) : null}
                        clientName={booking.customerName}
                        countryCode={booking.countryCode}
                        autoStartVoipSignal={voipTriggerCount}
                        onContextResolved={handleContextResolved}
                     />
                  </TabsContent>

                  {/* 7. AGREEMENTS TAB */}
                  <TabsContent value="files" className="mt-6 space-y-6">
                     <div className="grid lg:grid-cols-2 gap-6">
                        {/* Legal Agreements */}
                        <Card className="border-2 shadow-sm overflow-hidden flex flex-col h-full">
                           <CardHeader className="bg-muted/30 border-b pb-4">
                              <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /> Legal Contracts & Terms</CardTitle>
                           </CardHeader>
                           <div className="p-0 flex-1">
                              {[
                                 { name: "Operation Agreement", type: "Contract", status: "Signed", action: "View" },
                                 { name: "Service Agreement", type: "Contract", status: contractStatus === 'signed' ? "Signed" : "Pending Signature", action: contractStatus === 'signed' ? "View" : "Send Link" },
                                 { name: "T & C", type: "Policy", status: "Accepted", action: "View" },
                                 { name: "Disclaimer", type: "Policy", status: "Accepted", action: "View" },
                              ].map((doc, i) => (
                                 <div key={i} className="border-b last:border-0 p-4 flex items-center justify-between hover:bg-muted/30 transition-colors">
                                    <div className="flex flex-col">
                                       <p className="font-bold flex items-center gap-2">{doc.name}
                                          {doc.status === 'Signed' || doc.status === 'Accepted' ? (
                                             <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200">{doc.status} <CheckCircle2 className="h-3 w-3 ml-1" /></Badge>
                                          ) : (
                                             <Badge variant="outline" className="text-amber-700 border-amber-300 bg-amber-50">{doc.status}</Badge>
                                          )}
                                       </p>
                                       <div className="flex items-center gap-2 mt-1">
                                          <Badge variant="outline" className="text-[9px] uppercase font-black">{doc.type}</Badge>
                                          <p className="text-xs text-muted-foreground">
                                             {doc.status === 'Signed' || doc.status === 'Accepted' ? `Electronically bound and recorded.` : 'Requires client signature.'}
                                          </p>
                                       </div>
                                    </div>
                                    <div className="flex items-center gap-2">
                                       <Button variant={doc.action === "Send Link" ? "default" : "outline"} size="sm" className="font-bold">{doc.action}</Button>
                                    </div>
                                 </div>
                              ))}
                           </div>
                        </Card>

                        {/* Associated Documents */}
                        <Card className="border-2 shadow-sm overflow-hidden flex flex-col h-full">
                           <CardHeader className="bg-muted/30 border-b flex flex-row items-center justify-between py-4">
                              <CardTitle className="flex items-center gap-2"><FileText className="h-5 w-5 text-primary" /> Operational Documents</CardTitle>
                              <Button size="sm" className="font-bold gap-2"><FileText className="h-4 w-4" /> Upload</Button>
                           </CardHeader>
                           <div className="p-0 flex-1">
                              {[
                                 { name: "Trip_Sheet_Dispatch.pdf", type: "Internal", date: "System Generated", size: "1.1 MB" },
                              ].map((doc, i) => (
                                 <div key={i} className="flex items-center justify-between p-4 border-b last:border-0 hover:bg-muted/30 transition-colors">
                                    <div className="flex items-center gap-4">
                                       <div className="h-10 w-10 rounded bg-primary/10 flex items-center justify-center text-primary">
                                          <FileText className="h-5 w-5" />
                                       </div>
                                       <div>
                                          <p className="font-bold text-sm cursor-pointer hover:underline">{doc.name}</p>
                                          <div className="flex items-center gap-2 mt-0.5">
                                             <Badge variant="outline" className="text-[9px] uppercase font-black">{doc.type}</Badge>
                                             <span className="text-xs text-muted-foreground">{doc.date} &bull; {doc.size}</span>
                                          </div>
                                       </div>
                                    </div>
                                    <Button variant="ghost" size="icon">
                                       <MoreHorizontal className="h-4 w-4" />
                                    </Button>
                                 </div>
                              ))}
                           </div>
                        </Card>
                     </div>
                  </TabsContent>

                  {/* 8. LOST & FOUND TAB */}
                  <TabsContent value="lost_found" className="mt-6 space-y-6">
                     <Card className="border-2 shadow-sm relative overflow-hidden">
                        <div className="absolute top-0 right-0 p-8 opacity-5">
                           <Search className="h-32 w-32 text-primary" />
                        </div>
                        <CardHeader className="bg-muted/30 border-b flex flex-row items-center justify-between py-4">
                           <div>
                              <CardTitle className="flex items-center gap-2"><Search className="h-5 w-5 text-primary" /> Lost & Found Tracker</CardTitle>
                              <CardDescription className="mt-1">Log and manage items left behind on vehicles for this booking.</CardDescription>
                           </div>
                           <Button className="font-bold gap-2"><Search className="h-4 w-4" /> Report Found Item</Button>
                        </CardHeader>
                        <div className="p-0">
                           {/* Empty State / No items found (Simulated for this booking initially) */}
                           <div className="flex flex-col items-center justify-center py-16 text-center">
                              <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center mb-4">
                                 <Search className="h-8 w-8 text-muted-foreground/50" />
                              </div>
                              <h3 className="font-bold text-lg">No Items Reported</h3>
                              <p className="text-muted-foreground max-w-sm mt-2 text-sm">There are currently no lost and found items logged for this specific booking.</p>
                           </div>
                        </div>
                     </Card>
                  </TabsContent>

                  {/* 9. HISTORY TAB — COMPLETE TRIP MODIFICATION, FEE ADJUSTMENT & AUDIT LOG TIMELINE */}
                  <TabsContent value="history" className="mt-6 space-y-6">
                     <Card className="rounded-3xl border border-border/80 shadow-xs overflow-hidden">
                        <CardHeader className="bg-muted/20 border-b border-border/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-4">
                           <div>
                              <CardTitle className="flex items-center gap-2 font-black text-base">
                                 <History className="h-4 w-4 text-blue-600" />
                                 Job Audit Log &amp; Change Approval History
                              </CardTitle>
                              <CardDescription className="mt-1 text-xs">
                                 Complete immutable record of every update on Trip #{booking.ref}, who performed it, fare adjustments, and Client / SuperAdmin operator-change decisions.
                              </CardDescription>
                           </div>
                        </CardHeader>
                        <CardContent className="p-6 space-y-6">
                           {/* Original vs Revised Financial Audit Banner */}
                           {modificationHistory.length > 0 && (
                              <div className="rounded-2xl border border-blue-200 bg-blue-50/60 p-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                                 <div className="bg-white rounded-xl border border-slate-200 p-3">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                                       Original Booking Amount
                                    </span>
                                    <span className="font-mono text-base font-black text-slate-900 mt-0.5 block">
                                       {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(booking.originalBookingAmount || modificationHistory[modificationHistory.length - 1]?.previousTotal || booking.price))}
                                    </span>
                                 </div>
                                 <div className="bg-white rounded-xl border border-slate-200 p-3">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                                       Revised Booking Amount
                                    </span>
                                    <span className="font-mono text-base font-black text-emerald-700 mt-0.5 block">
                                       {new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Number(booking.price || 0))}
                                    </span>
                                 </div>
                                 <div className="bg-white rounded-xl border border-slate-200 p-3">
                                    <span className="text-[10px] font-black uppercase tracking-widest text-slate-400 block">
                                       Net Cumulative Adjustment
                                    </span>
                                    <span className="font-mono text-base font-black text-blue-700 mt-0.5 block">
                                       {(() => {
                                          const orig = Number(booking.originalBookingAmount || modificationHistory[modificationHistory.length - 1]?.previousTotal || booking.price);
                                          const diff = Math.round((Number(booking.price || 0) - orig) * 100) / 100;
                                          return `${diff > 0.01 ? "+" : diff < -0.01 ? "-" : ""}${new Intl.NumberFormat("en-US", { style: "currency", currency: booking.currency || "AED" }).format(Math.abs(diff))}`;
                                       })()}
                                    </span>
                                 </div>
                              </div>
                           )}

                           {/* Structured Client Trip Modifications & Fee Updates */}
                           {modificationHistory.length > 0 && (
                              <div className="space-y-4">
                                 <div className="flex items-center justify-between">
                                    <h4 className="text-xs font-black uppercase tracking-widest text-slate-500">
                                       Itinerary &amp; Fee Amendments ({modificationHistory.length})
                                    </h4>
                                 </div>
                                 <div className="space-y-3.5">
                                    {modificationHistory.map((entry: any, idx: number) => {
                                       const delta = Number(entry.feeDelta || 0);
                                       const entryCurrency = entry.currency || booking.currency || "AED";
                                       const fmt = (val: number) =>
                                          new Intl.NumberFormat("en-US", {
                                             style: "currency",
                                             currency: entryCurrency,
                                          }).format(Number(val || 0));
                                       return (
                                          <div
                                             key={entry.id || idx}
                                             className="rounded-2xl border border-slate-200 bg-slate-50/60 p-4 space-y-3"
                                          >
                                             <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2">
                                                   <Badge className="bg-blue-600 text-white font-black text-[10px]">
                                                      TRIP MODIFIED
                                                   </Badge>
                                                   <span className="text-xs font-black text-slate-900">
                                                      {entry.actorName || booking.customerName || "Client"}
                                                   </span>
                                                   <span className="text-[11px] text-slate-500">
                                                      &bull;{" "}
                                                      {entry.timestamp
                                                         ? new Date(entry.timestamp).toLocaleString("en-US", {
                                                            month: "short",
                                                            day: "2-digit",
                                                            year: "numeric",
                                                            hour: "2-digit",
                                                            minute: "2-digit",
                                                         })
                                                         : "Recorded"}
                                                   </span>
                                                </div>

                                                <div className="flex items-center gap-2">
                                                   <span className="text-xs font-mono font-bold text-slate-600">
                                                      {fmt(entry.previousTotal)} &rarr;{" "}
                                                      <strong className="text-slate-950">{fmt(entry.newTotal)}</strong>
                                                   </span>
                                                   <Badge
                                                      variant="outline"
                                                      className={`font-mono text-[10.5px] font-black ${delta > 0.01
                                                         ? "bg-amber-50 text-amber-800 border-amber-300"
                                                         : delta < -0.01
                                                            ? "bg-emerald-50 text-emerald-800 border-emerald-300"
                                                            : "bg-slate-100 text-slate-700 border-slate-300"
                                                         }`}
                                                   >
                                                      {delta > 0.01
                                                         ? `+${fmt(delta)} Fee`
                                                         : delta < -0.01
                                                            ? `-${fmt(Math.abs(delta))} Credit`
                                                            : "No Fee Change"}
                                                   </Badge>
                                                </div>
                                             </div>

                                             {Array.isArray(entry.changes) && entry.changes.length > 0 && (
                                                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                                                   {entry.changes.map((ch: any, cIdx: number) => (
                                                      <div
                                                         key={`${ch.field}-${cIdx}`}
                                                         className="bg-white rounded-xl border border-slate-200/80 px-3 py-2 text-xs"
                                                      >
                                                         <span className="text-[9.5px] font-black uppercase tracking-wider text-slate-400 block">
                                                            {ch.label}
                                                         </span>
                                                         <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                                                            <span className="line-through text-slate-400 truncate max-w-[180px]">
                                                               {ch.before}
                                                            </span>
                                                            <ArrowRight className="w-3 h-3 text-blue-600 shrink-0" />
                                                            <span className="font-bold text-slate-900 truncate max-w-[210px]">
                                                               {ch.after}
                                                            </span>
                                                         </div>
                                                      </div>
                                                   ))}
                                                </div>
                                             )}

                                             {Number(entry.shortNoticeAmendmentFee || 0) > 0 && (
                                                <p className="text-[11px] font-semibold text-amber-800 bg-amber-50/80 border border-amber-200/70 rounded-lg px-2.5 py-1 w-fit">
                                                   Includes {fmt(entry.shortNoticeAmendmentFee)} short-notice (&lt;24h) dispatch amendment fee.
                                                </p>
                                             )}
                                          </div>
                                       );
                                    })}
                                 </div>
                              </div>
                           )}

                           {/* Complete Chronological Audit & Operational Log */}
                           <div className="space-y-3">
                              <h4 className="text-xs font-black uppercase tracking-widest text-slate-500">
                                 Actor-Attributed Job Audit Log
                              </h4>
                              <div className="relative pl-5 border-l-2 border-slate-200 space-y-4">
                                 {bookingLogs.map((log: any, idx: number) => {
                                    const fin = log.metadata?.financial_impact;
                                    const roleLabel =
                                       log.actorRole ||
                                       log.metadata?.actor_role ||
                                       (log.metadata?.actor_portal === "superadmin"
                                          ? "SuperAdmin"
                                          : log.metadata?.actor_portal === "fleet-operators"
                                             ? "Fleet Operator"
                                             : "Client");
                                    return (
                                       <div key={log.id || idx} className="relative">
                                          <span className="absolute -left-[25px] top-1.5 h-3 w-3 rounded-full bg-blue-600 ring-4 ring-white" />
                                          <div className="rounded-2xl border border-slate-200/80 bg-white p-3.5 space-y-1.5">
                                             <div className="flex flex-wrap items-center justify-between gap-2">
                                                <div className="flex items-center gap-2 flex-wrap">
                                                   <Badge variant="outline" className="text-[10px] font-black uppercase">
                                                      {String(log.action || "EVENT").replace(/_/g, " ")}
                                                   </Badge>
                                                   <span className="text-xs font-black text-slate-900">
                                                      Updated by: {log.actor || "TransHola Platform"}
                                                   </span>
                                                   <Badge
                                                      className={`text-[9.5px] font-black uppercase ${roleLabel === "SuperAdmin"
                                                         ? "bg-purple-100 text-purple-800 border-purple-200"
                                                         : roleLabel === "Fleet Operator"
                                                            ? "bg-indigo-100 text-indigo-800 border-indigo-200"
                                                            : "bg-blue-100 text-blue-800 border-blue-200"
                                                         }`}
                                                   >
                                                      {roleLabel}
                                                   </Badge>
                                                </div>
                                                <span className="text-[11px] font-mono text-slate-500">
                                                   {log.timestamp
                                                      ? new Date(log.timestamp).toLocaleString("en-US", {
                                                         month: "short",
                                                         day: "2-digit",
                                                         year: "numeric",
                                                         hour: "2-digit",
                                                         minute: "2-digit",
                                                      })
                                                      : ""}
                                                </span>
                                             </div>
                                             {(log.requestedBy || log.decidedBy) && (
                                                <div className="text-[11px] font-semibold text-slate-600 flex flex-wrap items-center gap-2">
                                                   {log.requestedBy && <span>Requested by: <strong>{log.requestedBy}</strong></span>}
                                                   {log.decidedBy && <span>&bull; Decision by: <strong className="text-emerald-700">{log.decidedBy}</strong></span>}
                                                </div>
                                             )}
                                             {log.detail && (
                                                <p className="text-xs text-slate-600 leading-relaxed">{log.detail}</p>
                                             )}
                                             {fin && typeof fin.newTotal === "number" && (
                                                <div className="text-[11px] font-mono font-bold text-slate-700 bg-slate-50 border border-slate-200/80 rounded-lg px-2.5 py-1 w-fit">
                                                   Fare: {fin.currency || booking.currency} {Number(fin.previousTotal || 0).toFixed(2)} &rarr;{" "}
                                                   {fin.currency || booking.currency} {Number(fin.newTotal || 0).toFixed(2)}
                                                </div>
                                             )}
                                          </div>
                                       </div>
                                    );
                                 })}

                                 {/* Initial Reservation Created Milestone */}
                                 <div className="relative">
                                    <span className="absolute -left-[25px] top-1.5 h-3 w-3 rounded-full bg-emerald-500 ring-4 ring-white" />
                                    <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 space-y-1">
                                       <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div className="flex items-center gap-2">
                                             <Badge className="bg-emerald-600 text-white text-[10px] font-black">
                                                BOOKING CREATED
                                             </Badge>
                                             <span className="text-xs font-bold text-slate-900">
                                                {booking.customerName}
                                             </span>
                                          </div>
                                          <span className="text-[11px] font-mono text-slate-500">
                                             {booking.createdAtIso
                                                ? new Date(booking.createdAtIso).toLocaleString("en-US", {
                                                   month: "short",
                                                   day: "2-digit",
                                                   year: "numeric",
                                                   hour: "2-digit",
                                                   minute: "2-digit",
                                                })
                                                : "Confirmed"}
                                          </span>
                                       </div>
                                       <p className="text-xs text-slate-600">
                                          Reservation #{booking.ref} confirmed from {booking.route?.pickup} to {booking.route?.destination}.
                                       </p>
                                    </div>
                                 </div>
                              </div>
                           </div>
                        </CardContent>
                     </Card>
                  </TabsContent>

                  {/* 10. REVIEWS TAB */}
                  <TabsContent value="reviews" className="mt-6">
                     <ClientTripReviewCard
                        bookingId={booking.id}
                        bookingRef={booking.ref}
                        clientName={booking.customerName}
                        driverName={
                           primaryDriver
                              ? `${primaryDriver.first_name || ""} ${primaryDriver.last_name || ""}`.trim()
                              : undefined
                        }
                        vehicleName={primaryVehicle?.name || booking.vehicleType}
                     />
                  </TabsContent>
               </Tabs>



               {/* Asset Selection Sheet */}

            </>
         )}


         {/* Client Upcoming Trip Editor Modal */}
         {booking && (
            <EditUpcomingTripDialog
               open={isEditTripOpen}
               onOpenChange={(nextOpen) => {
                  setIsEditTripOpen(nextOpen);
                  if (!nextOpen && searchParams?.get("edit") === "1") {
                     router.replace(`/trips/${encodeURIComponent(String(booking.id))}`, { scroll: false });
                  }
               }}
               booking={booking}
               onSaved={() => {
                  fetchBooking();
               }}
            />
         )}

         {/* Direct Trip Cancellation Confirmation Modal with Predefined + Custom Reasons & Live Policy Evaluation */}
         {booking && isCancelModalOpen && (
            <div className="fixed inset-0 z-[10030] flex items-center justify-center bg-slate-950/50 backdrop-blur-xs p-4 animate-in fade-in duration-200 overflow-y-auto">
               <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-xl w-full p-6 space-y-4 my-auto max-h-[92vh] overflow-y-auto">
                  <div className="flex items-start justify-between gap-3">
                     <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-full bg-rose-100 border-4 border-rose-50 flex items-center justify-center shrink-0">
                           <AlertTriangle className="w-5 h-5 text-rose-600" />
                        </div>
                        <div>
                           <h3 className="text-lg font-black text-slate-900">Cancel Trip #{booking.ref}?</h3>
                           <p className="text-xs text-slate-500 leading-relaxed">
                              Please select why you are cancelling so we can log your request accurately and release the assigned fleet.
                           </p>
                        </div>
                     </div>
                     <button
                        type="button"
                        onClick={() => { setIsCancelModalOpen(false); setCancelErrorMsg(null); }}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                     >
                        <X className="w-4 h-4" />
                     </button>
                  </div>

                  {/* Predefined Cancellation Reasons + "Other" Custom Input */}
                  <div className="space-y-2">
                     <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                        Reason for Cancellation <span className="text-rose-600">*</span>
                     </label>
                     <div className="grid grid-cols-1 gap-1.5 max-h-56 overflow-y-auto pr-1">
                        {CLIENT_CANCELLATION_REASONS.map((item) => {
                           const isSelected = selectedCancelReasonCode === item.code;
                           return (
                              <button
                                 key={item.code}
                                 type="button"
                                 onClick={() => {
                                    setSelectedCancelReasonCode(item.code);
                                    setCancelErrorMsg(null);
                                 }}
                                 className={`text-left px-3.5 py-2.5 rounded-xl border transition-all flex items-start gap-3 cursor-pointer ${isSelected
                                    ? "border-rose-500 bg-rose-50/70 ring-1 ring-rose-500/30"
                                    : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"
                                    }`}
                              >
                                 <span className={`mt-0.5 h-4 w-4 rounded-full border-2 flex items-center justify-center shrink-0 ${isSelected ? "border-rose-600 bg-rose-600" : "border-slate-300 bg-white"
                                    }`}>
                                    {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
                                 </span>
                                 <div className="min-w-0 flex-1">
                                    <p className={`text-xs font-bold leading-snug ${isSelected ? "text-rose-950" : "text-slate-800"}`}>
                                       {item.label}
                                    </p>
                                    <p className="text-[10.5px] text-slate-500 leading-tight mt-0.5">
                                       {item.description}
                                    </p>
                                 </div>
                              </button>
                           );
                        })}
                     </div>

                     {selectedCancelReasonCode === "other" && (
                        <div className="pt-1.5 space-y-1 animate-in fade-in slide-in-from-top-1 duration-150">
                           <label className="text-[11px] font-black uppercase tracking-wider text-slate-700 block">
                              Specify Your Reason <span className="text-rose-600">*</span>
                           </label>
                           <textarea
                              rows={3}
                              value={customCancelReasonText}
                              onChange={(e) => {
                                 setCustomCancelReasonText(e.target.value);
                                 if (cancelErrorMsg) setCancelErrorMsg(null);
                              }}
                              placeholder="Please enter your reason for cancelling this trip..."
                              className="w-full rounded-xl border border-slate-300 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20 px-3 py-2 text-xs text-slate-900 outline-none resize-none"
                              autoFocus
                           />
                        </div>
                     )}
                  </div>

                  {isLoadingCancelPreview ? (
                     <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 text-xs text-slate-500 flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" /> Evaluating live cancellation policy tier...
                     </div>
                  ) : cancelPolicyPreview ? (
                     <div className={`p-3.5 rounded-xl border space-y-2 text-xs ${cancelPolicyPreview.blockedByCutoff
                        ? "bg-rose-50 border-rose-200 text-rose-900"
                        : cancelPolicyPreview.creditOnly
                           ? "bg-indigo-50/70 border-indigo-200 text-indigo-950"
                           : cancelPolicyPreview.refundAllowed
                              ? "bg-emerald-50/70 border-emerald-200 text-emerald-950"
                              : "bg-amber-50/80 border-amber-200 text-amber-950"
                        }`}>
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                           <span className="font-black text-sm">{cancelPolicyPreview.summaryHeadline}</span>
                           <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-white/80 border">
                              Cancellation #{cancelPolicyPreview.occurrenceNumber} in {cancelPolicyPreview.windowDays}d
                           </span>
                        </div>
                        <p className="text-[11px] leading-relaxed opacity-90">{cancelPolicyPreview.summaryDetail}</p>
                        <div className="grid grid-cols-3 gap-2 pt-2 border-t border-black/10 text-[11px]">
                           <div>
                              <span className="text-[10px] uppercase font-bold opacity-65 block">Refund</span>
                              <span className="font-black">{cancelPolicyPreview.refundAllowed && !cancelPolicyPreview.creditOnly ? "Yes" : "No"}</span>
                           </div>
                           <div>
                              <span className="text-[10px] uppercase font-bold opacity-65 block">Credit Only</span>
                              <span className="font-black">{cancelPolicyPreview.creditOnly ? "Yes" : "No"}</span>
                           </div>
                           <div>
                              <span className="text-[10px] uppercase font-bold opacity-65 block">Credit Expiry</span>
                              <span className="font-black">
                                 {cancelPolicyPreview.creditOnly
                                    ? cancelPolicyPreview.creditExpiresAt
                                       ? new Date(cancelPolicyPreview.creditExpiresAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
                                       : "Never Expires"
                                    : "N/A"}
                              </span>
                           </div>
                        </div>
                     </div>
                  ) : null}

                  {cancelErrorMsg && (
                     <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-bold text-rose-700">
                        {cancelErrorMsg}
                     </div>
                  )}

                  <div className="flex items-center justify-end gap-2.5 pt-3 border-t border-slate-100">
                     <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                           setIsCancelModalOpen(false);
                           setCancelErrorMsg(null);
                        }}
                        disabled={isCancellingTrip}
                        className="rounded-xl font-bold text-xs cursor-pointer"
                     >
                        Keep Reservation
                     </Button>
                     <Button
                        type="button"
                        onClick={handleConfirmCancelTrip}
                        disabled={
                           isCancellingTrip ||
                           Boolean(cancelPolicyPreview?.blockedByCutoff) ||
                           !selectedCancelReasonCode ||
                           (selectedCancelReasonCode === "other" && customCancelReasonText.trim().length < 3)
                        }
                        className="rounded-xl font-bold text-xs bg-rose-600 hover:bg-rose-700 text-white gap-1.5 cursor-pointer disabled:opacity-50"
                     >
                        {isCancellingTrip ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                        Confirm Cancellation
                     </Button>
                  </div>
               </div>
            </div>
         )}

         {/* Quick Jump to Force-Mounted Live Trip Chat & VoIP Tab (Never spawns duplicate WebRTC rooms) */}
         {booking && activeTab !== "client_comm" && (
            <div className="fixed bottom-6 right-6 z-[9990] flex flex-col items-end gap-3">
               <button
                  onClick={() => setActiveTab("client_comm")}
                  title={`Open Live Chat & VoIP for Trip #${booking.ref}`}
                  className="h-14 w-14 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center shadow-lg hover:scale-105 transition-all cursor-pointer relative"
               >
                  <MessageCircle className="h-6 w-6" />
                  {hasUnread && (
                     <span className="absolute top-0 right-0 h-3.5 w-3.5 rounded-full bg-rose-500 border-2 border-white animate-pulse" />
                  )}
               </button>
            </div>
         )}
      </div>
   )
}
