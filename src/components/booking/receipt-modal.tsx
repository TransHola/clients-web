"use client"

import * as React from "react"
import { Printer, Download, X, Car, Users, QrCode, CreditCard, ShieldCheck } from "lucide-react"
import { computeOptionPricingBreakdown } from "@/lib/additional-services-pricing"
import {
  resolveETicketFleetManifest,
  resolveETicketItinerary,
} from "@/components/booking/airline-boarding-pass"

interface ReceiptModalProps {
  isOpen: boolean
  onClose: () => void
  bookingDetails?: any
}

function formatDateStr(dateStr: string): string {
  if (!dateStr) return ''
  try {
    const [y, m, d] = dateStr.split('-')
    const date = new Date(parseInt(y), parseInt(m)-1, parseInt(d))
    return new Intl.DateTimeFormat(undefined, { dateStyle: 'long' }).format(date)
  } catch {
    return dateStr
  }
}

function formatTimeStr(timeStr: string): string {
  if (!timeStr) return ''
  const [h, m] = timeStr.split(':')
  if (!h || !m) return timeStr
  const hour = parseInt(h, 10)
  let displayH = hour % 12
  if (displayH === 0) displayH = 12
  const ampm = hour < 12 ? 'AM' : 'PM'
  return `${displayH}:${m} ${ampm}`
}

export function ReceiptModal({ isOpen, onClose, bookingDetails }: ReceiptModalProps) {
  if (!isOpen) return null

  const handlePrint = () => window.print()
  const handleDownload = () => setTimeout(() => window.print(), 100)

  const b = bookingDetails || {}
  const ref = b.ref || "TRN-PENDING"
  const itinerary = resolveETicketItinerary(b)
  const pickup = itinerary.pickupAddress || "Pending Pickup Location"
  const dropoff = itinerary.finalDestinationAddress || "Pending Final Destination"
  const normalizedStops = itinerary.stops
  const startDate = b.startDate ? formatDateStr(b.startDate) : "Pending Date"
  const startTime = b.startTime ? formatTimeStr(b.startTime) : "Pending Time"
  const passengers = b.passengers || 1
  const option = b.option || { label: "Standard Class", price: b.price || 0 }

  const fleetManifest = resolveETicketFleetManifest({
    vehicles: option.vehicles || b.vehicles,
    option,
    fallbackLabel: b.vehicle_type || option.label || "Premium Fleet",
    passengersCount: Number(passengers),
  })
  const exactVehicles = fleetManifest.summaryWithCapacity

  const passengerName = b.passengerName || "Charter Client"
  const currency = String(b.currency || "AED").toUpperCase()
  const countryCode = String(b.countryCode || b.pickup?.countryCode || "AE").toUpperCase()
  const pricing = computeOptionPricingBreakdown(
    {
      ...option,
      price: option.price ?? b.price ?? 0,
      vehicleBasePrice: option.vehicleBasePrice ?? b.vehicleBasePrice ?? b.pricingBreakdown?.vehicleGrossCost,
    },
    b.selectedAmenities || b.amenities || [],
    {
      countryCode,
      currency,
      daysCount: Array.isArray(b.multiDayStore) ? b.multiDayStore.length : 1,
    }
  )
  const rawTotal = Number(option.price ?? b.price ?? 0)
  const total =
    pricing.additionalServices.length > 0 && pricing.finalGrossTotal > rawTotal
      ? pricing.finalGrossTotal
      : rawTotal || pricing.finalGrossTotal
  const vehicleGross = pricing.vehicleGrossCost
  const intermediateStopCharge = Math.max(
    0,
    Number(b.intermediateStopChargeGross ?? option.intermediateStopChargeGross ?? 0)
  )
  const baseVehicleCharterGross = Math.max(
    0,
    Math.round((vehicleGross - intermediateStopCharge) * 100) / 100
  )
  const originalBookingAmount = Number(b.originalBookingAmount ?? option.originalPrice ?? 0)
  const additionalLines = pricing.additionalServices
  const tax = pricing.combinedTaxAmount
  const netSubtotal = pricing.combinedNetSubtotal
  const ataTime = b.ataTime ? formatTimeStr(b.ataTime) : b.endTime ? formatTimeStr(b.endTime) : option.eta || "Scheduled"

  return (
    <div className="fixed inset-0 z-[99999] flex flex-col bg-slate-900/95 backdrop-blur-md overflow-y-auto no-print">
      
      {/* Top Action Bar */}
      <div className="sticky top-0 z-10 flex items-center justify-between px-6 py-4 bg-[#0f172a]/90 backdrop-blur-md border-b border-slate-800 no-print shadow-2xl">
        <div className="flex items-center gap-4">
          <button onClick={onClose} className="w-10 h-10 flex items-center justify-center rounded-full bg-slate-800 hover:bg-slate-700 text-slate-300 transition-colors">
            <X className="w-5 h-5" />
          </button>
          <div className="flex flex-col">
            <h2 className="text-lg font-black text-white leading-tight">E-Ticket &amp; Receipt</h2>
            <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">{ref}</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button onClick={handlePrint} className="flex items-center gap-2 px-4 py-2 bg-slate-800 hover:bg-slate-700 text-white font-bold rounded-lg text-sm transition-colors border border-slate-700">
            <Printer className="w-4 h-4" /> Print
          </button>
          <button onClick={handleDownload} className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold rounded-lg text-sm transition-colors shadow-[0_0_15px_rgba(16,185,129,0.3)]">
            <Download className="w-4 h-4" /> Save PDF
          </button>
        </div>
      </div>

      {/* A4 Document Canvas */}
      <div className="flex-1 py-10 flex justify-center px-4 w-full">
        <div className="bg-white w-full max-w-[850px] min-h-[1100px] shadow-2xl overflow-hidden print:shadow-none print:m-0 print:border-none relative flex flex-col font-sans">
          
          <style>
            {`
              @media print {
                @page { margin: 0; size: A4 portrait; }
                body { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
                .no-print { display: none !important; }
              }
            `}
          </style>

          {/* Premium Header (Dark) */}
          <div className="bg-[#0f172a] text-white p-12 flex justify-between items-start relative overflow-hidden print:bg-[#0f172a]">
            {/* Background Accent */}
            <div className="absolute top-[-50%] right-[-10%] w-[300px] h-[300px] bg-blue-600/30 rounded-full blur-[80px]" />
            <div className="absolute bottom-[-20%] left-0 w-[200px] h-[200px] bg-emerald-500/20 rounded-full blur-[60px]" />
            
            <div className="relative z-10">
              <div className="text-4xl font-black tracking-tighter mb-2 flex items-center gap-3">
                TRANSHOLA <ShieldCheck className="w-8 h-8 text-emerald-400" />
              </div>
              <div className="text-sm text-slate-400 font-medium uppercase tracking-[0.2em]">Global Transport Network</div>
            </div>

            <div className="text-right relative z-10 flex flex-col items-end">
              <div className="bg-white/10 backdrop-blur-md border border-white/20 p-3 rounded-xl mb-4">
                <QrCode className="w-16 h-16 text-white" strokeWidth={1} />
              </div>
              <div className="text-2xl font-black text-emerald-400 mb-1">E-TICKET</div>
              <div className="text-sm font-mono text-slate-300">{ref}</div>
            </div>
          </div>

          <div className="p-12 flex-1 flex flex-col">
            
            <div className="grid grid-cols-3 gap-8 mb-12 pb-12 border-b border-slate-200">
              <div className="col-span-2">
                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Client Details</h3>
                <p className="text-xl font-bold text-slate-900 mb-1">{passengerName}</p>
                <div className="flex items-center gap-3 mt-3 flex-wrap">
                  <Badge icon={Users} label={`${passengers} Passenger${passengers !== 1 ? 's' : ''}`} />
                  {fleetManifest.units.map((u, idx) => (
                    <Badge
                      key={idx}
                      icon={Car}
                      label={
                        u.count > 1
                          ? `${u.count}× ${u.type} (${u.seatsPerUnit} Seats ea. · ${u.totalSeats} Seats)`
                          : `${u.count}× ${u.type} (${u.seatsPerUnit} Seats)`
                      }
                    />
                  ))}
                  {fleetManifest.units.length > 1 && (
                    <Badge icon={Car} label={`Total Capacity: ${fleetManifest.totalSeats} Seats`} />
                  )}
                </div>
              </div>
              
              <div>
                <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Trip Schedule</h3>
                <p className="text-base font-bold text-slate-900 mb-1">{startDate}</p>
                <p className="text-sm font-medium text-slate-500">Pickup at {startTime}</p>
              </div>
            </div>

            {/* Itinerary Timeline */}
            <div className="mb-12">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-6">Confirmed Itinerary</h3>
              <div className="bg-slate-50 border border-slate-100 rounded-2xl p-8 relative">
                
                {/* Connecting Line */}
                <div className="absolute left-[39px] top-[48px] bottom-[48px] w-0.5 bg-slate-200" />

                <div className="flex gap-6 relative z-10 mb-12">
                  <div className="w-4 h-4 rounded-full bg-emerald-500 ring-8 ring-emerald-50 mt-1 flex-shrink-0" />
                  <div>
                    <p className="text-[11px] font-bold text-emerald-600 uppercase tracking-widest mb-1">Departure ({startTime})</p>
                    <p className="text-lg font-bold text-slate-900 leading-snug">{pickup}</p>
                  </div>
                </div>

                {normalizedStops.map((stop, idx) => (
                  <div key={idx} className="flex gap-6 relative z-10 mb-10">
                    <div className="w-4 h-4 rounded-full bg-amber-500 ring-8 ring-amber-50 mt-1 flex-shrink-0" />
                    <div>
                      <p className="text-[11px] font-bold text-amber-700 uppercase tracking-widest mb-1">
                        Stop {idx + 1}{stop.stopDurationMin ? ` (${stop.stopDurationMin} min wait)` : ""}
                      </p>
                      <p className="text-lg font-bold text-slate-900 leading-snug">{stop.address || stop.name}</p>
                    </div>
                  </div>
                ))}

                <div className="flex gap-6 relative z-10">
                  <div className="w-4 h-4 rounded-full bg-blue-600 ring-8 ring-blue-50 mt-1 flex-shrink-0" />
                  <div>
                    <p className="text-[11px] font-bold text-blue-600 uppercase tracking-widest mb-1">Final Destination (ETA {ataTime})</p>
                    <p className="text-lg font-bold text-slate-900 leading-snug">{dropoff}</p>
                  </div>
                </div>

              </div>
            </div>

            {/* Invoice Breakdown */}
            <div className="mt-auto">
              <h3 className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-4">Payment Summary</h3>
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="py-4 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider">Description</th>
                      <th className="py-4 px-6 text-[11px] font-bold text-slate-500 uppercase tracking-wider text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {originalBookingAmount > 0 && Math.abs(total - originalBookingAmount) > 0.01 && (
                      <tr className="bg-slate-50/60">
                        <td className="py-3 px-6 text-xs font-semibold text-slate-500">
                          Original Booking Amount (Prior to Itinerary Amendment {b.latestAmendmentRef || ""})
                        </td>
                        <td className="py-3 px-6 text-xs font-bold text-slate-600 text-right">
                          {currency} {originalBookingAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td className="py-4 px-6 text-sm font-semibold text-slate-800">Vehicle Cost ({exactVehicles})</td>
                      <td className="py-4 px-6 text-sm font-bold text-slate-900 text-right">{currency} {baseVehicleCharterGross.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    </tr>
                    {intermediateStopCharge > 0 && (
                      <tr>
                        <td className="py-4 px-6 text-sm font-semibold text-amber-800">
                          Intermediate Stops &amp; Waypoint Coverage ({Array.isArray(b.stops) ? b.stops.length : 1} stop)
                        </td>
                        <td className="py-4 px-6 text-sm font-bold text-amber-800 text-right">
                          + {currency} {intermediateStopCharge.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    )}
                    {additionalLines.map((svc) => (
                      <tr key={svc.rawAmenity}>
                        <td className="py-4 px-6 text-sm font-semibold text-blue-700">
                          {svc.label}
                          <span className="block text-xs font-normal text-slate-500 mt-0.5">{svc.sublabel}</span>
                        </td>
                        <td className="py-4 px-6 text-sm font-bold text-blue-700 text-right">
                          + {currency} {svc.grossAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                    {tax > 0 && (
                      <tr className="bg-slate-50/70">
                        <td className="py-3 px-6 text-xs font-medium text-slate-500">
                          Includes {pricing.taxLabel} (Net Subtotal: {currency} {netSubtotal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                        </td>
                        <td className="py-3 px-6 text-xs font-semibold text-slate-600 text-right">{currency} {tax.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                      </tr>
                    )}
                  </tbody>
                  <tfoot className="bg-[#0f172a] text-white">
                    <tr>
                      <td className="py-5 px-6 font-bold text-sm">TOTAL AMOUNT CONFIRMED</td>
                      <td className="py-5 px-6 font-black text-xl text-emerald-400 text-right">{currency} {total.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            <div className="mt-8 flex items-center justify-between text-xs text-slate-400 border-t border-slate-100 pt-6">
              <div className="flex items-center gap-2">
                <CreditCard className="w-4 h-4" /> Securely processed online
              </div>
              <div>
                Transhola Inc. • contact@transhola.com
              </div>
            </div>

          </div>
        </div>
      </div>
    </div>
  )
}

function Badge({ icon: Icon, label }: { icon: any, label: string }) {
  return (
    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 border border-slate-200">
      <Icon className="w-3.5 h-3.5 text-slate-500" />
      <span className="text-xs font-bold text-slate-700">{label}</span>
    </div>
  )
}
