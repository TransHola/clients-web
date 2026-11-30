"use client"

import * as React from "react"
import { ClientHeader } from "@/components/layout/client-header"
import { PortalAccessGuard } from "@/components/layout/portal-access-guard"
import { BookingPanel } from "@/components/booking/booking-panel"
import { LiveMapWrapper } from "@/components/map/live-map-wrapper"
import { VehicleDetailsPanel } from "@/components/booking/vehicle-details-panel"
import { GisClient } from "@/lib/gis-client"
import type { GeoContext } from "@/components/booking/city-selector-modal"
import type { PinLocation, StopLocation } from "@/components/map/live-map"

export default function Home() {
  const [pickup, setPickup] = React.useState<any>(null)
  const [dropoff, setDropoff] = React.useState<any>(null)
  const [returnLoc, setReturnLoc] = React.useState<any>(null)
  const [stops, setStops] = React.useState<StopLocation[]>([])
  const [userLocation, setUserLocation] = React.useState<{ lat: number; lon: number } | null>(null)
  const [clientPhysicalLocation, setClientPhysicalLocation] = React.useState<{
    lat: number
    lon: number
    displayLabel?: string
    buildingName?: string
  } | null>(null)
  const [connectedArea, setConnectedArea] = React.useState<GeoContext>(() => {
    const initial = GisClient.getInitialTimezoneContext()
    return {
      city: initial.city,
      country: initial.country,
      countryCode: initial.countryCode,
      lat: initial.lat,
      lon: initial.lon,
      distanceUnit: initial.distanceUnit,
    }
  })
  const [bookingStep, setBookingStep] = React.useState<"search" | "quotation" | "timeline">("search")
  const [isItineraryLocked, setIsItineraryLocked] = React.useState<boolean>(true)
  const [selectedQuote, setSelectedQuote] = React.useState<any | null>(null)
  const [tripType, setTripType] = React.useState<string>("oneway")
  const [shuttleVehicles, setShuttleVehicles] = React.useState<number>(1)
  const [multiDayStore, setMultiDayStore] = React.useState<any[]>([])
  const [countryCode, setCountryCode] = React.useState<string>(() => GisClient.getInitialTimezoneContext().countryCode || "AE")
  const [distanceUnit, setDistanceUnit] = React.useState<string>(() => GisClient.getInitialTimezoneContext().distanceUnit || "km")

  // Track the "pinned" (drag-adjusted) locations separately from the typed ones
  const [pickupPinned, setPickupPinned] = React.useState<PinLocation | null>(null)
  const [dropoffPinned, setDropoffPinned] = React.useState<PinLocation | null>(null)

  // Detect user location (Edge/IP area immediately + precise GPS if granted) on mount
  React.useEffect(() => {
    let active = true
    GisClient.detectEdgeContext()
      .then((ctx) => {
        if (!active || !ctx) return
        setConnectedArea((prev) => ({
          ...prev,
          city: ctx.city,
          country: ctx.country,
          countryCode: ctx.countryCode,
          lat: ctx.lat,
          lon: ctx.lon,
          distanceUnit: ctx.distanceUnit || prev.distanceUnit,
        }))
      })
      .catch(() => {})

    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          if (!active) return
          // 100% Water-Proof & Building-Aware Localization: NEVER pass raw unverified GPS coords to map!
          const mesh = await GisClient.fetchCurbMesh(pos.coords.latitude, pos.coords.longitude, pos.coords.accuracy)
          if (!active) return
          if (mesh && mesh.primaryPickup && mesh.clientPosition) {
            setClientPhysicalLocation({
              lat: mesh.clientPosition.lat,
              lon: mesh.clientPosition.lon,
              displayLabel: mesh.clientPosition.displayLabel,
              buildingName: mesh.clientPosition.buildingName,
            })
            setUserLocation({ lat: mesh.primaryPickup.lat, lon: mesh.primaryPickup.lon })
            if (mesh.city || mesh.countryCode) {
              setConnectedArea((prev) => ({
                ...prev,
                city: mesh.city || prev.city,
                country: mesh.country || prev.country,
                countryCode: mesh.countryCode || prev.countryCode,
                lat: mesh.primaryPickup.lat,
                lon: mesh.primaryPickup.lon,
              }))
              if (mesh.countryCode) {
                setCountryCode(mesh.countryCode)
              }
            }
            return
          }
          const snapped = await GisClient.snapToDrivableRoad(pos.coords.latitude, pos.coords.longitude)
          if (!active) return
          setClientPhysicalLocation({
            lat: snapped.lat,
            lon: snapped.lon,
            displayLabel: snapped.name ? `You · ${snapped.name.split("·")[0].trim()}` : "You",
          })
          setUserLocation({ lat: snapped.lat, lon: snapped.lon })
          if (snapped.city || snapped.countryCode) {
            setConnectedArea((prev) => ({
              ...prev,
              city: snapped.city || prev.city,
              country: snapped.country || prev.country,
              countryCode: snapped.countryCode || prev.countryCode,
              lat: snapped.lat,
              lon: snapped.lon,
            }))
            if (snapped.countryCode) {
              setCountryCode(snapped.countryCode)
            }
          }
        },
        () => {},
        { timeout: 6000, maximumAge: 60000 }
      )
    }
    return () => {
      active = false
    }
  }, [])

  // When typed location changes → clear any previous pin adjustment
  const handlePickupChange = (loc: any) => {
    setPickup(loc)
    setPickupPinned(null)
  }
  const handleDropoffChange = (loc: any) => {
    setDropoff(loc)
    setDropoffPinned(null)
  }

  // When pin is dragged on map → update pinned position
  const handlePickupMoved = (loc: PinLocation) => {
    setPickupPinned(loc)
    setPickup(loc)
  }
  const handleDropoffMoved = (loc: PinLocation) => {
    setDropoffPinned(loc)
    setDropoff(loc)
  }

  // When a shuttle stop pin is dragged on the map → update that stop's loc
  const handleStopMoved = (id: string, loc: PinLocation) => {
    setStops(prev => prev.map(s => s.id === id ? { ...s, address: loc.address, loc } : s))
  }

  // Reinstate original typed addresses
  const reinstatePickup = () => {
    if (!pickupPinned) return
    setPickup(null)
    setPickupPinned(null)
  }
  const reinstateDropoff = () => {
    if (!dropoffPinned) return
    setDropoff(null)
    setDropoffPinned(null)
  }

  const handleRestoreRoute = (p: PinLocation, d: PinLocation, s: StopLocation[]) => {
    setPickup(p)
    setPickupPinned(p) // Also mark as pinned so they know it was dragged/restored
    setDropoff(d)
    setDropoffPinned(d)
    setStops(s)
  }

  return (
    <div className="relative h-screen w-full flex flex-col overflow-hidden bg-white dark:bg-slate-950 font-sans text-slate-900 dark:text-slate-50">
      
      {/* 1. HEADER */}
      <div className="flex-none z-50 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
        <ClientHeader />
      </div>

      {/* 2. MAIN SPLIT CONTENT */}
      <PortalAccessGuard>
      <div className="flex-1 flex flex-col md:flex-row overflow-hidden relative p-3 md:p-4 gap-3 md:gap-4 bg-slate-50 dark:bg-slate-900">
        
        {/* LEFT BLOCK — Booking Panel (Expands cleanly into Itinerary + Recommended Fleet columns on quotation step) */}
        <div 
          className={`flex-none h-[60%] md:h-full flex flex-col z-20 transition-all duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] overflow-hidden ${
            bookingStep === 'quotation'
              ? 'md:flex-[1.65] bg-transparent border-none shadow-none rounded-none'
              : 'md:flex-none bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl md:rounded-3xl'
          }`}
          style={{ 
            width: typeof window !== 'undefined' && window.innerWidth < 768 ? '100%' : (bookingStep === 'quotation' ? 'auto' : '540px'),
            minWidth: typeof window !== 'undefined' && window.innerWidth >= 768 && bookingStep === 'quotation' ? '760px' : 'auto',
            maxWidth: typeof window !== 'undefined' && window.innerWidth >= 768 && bookingStep === 'quotation' ? '960px' : '100%',
          }}
        >
          <div className={`flex-1 min-h-0 custom-scrollbar ${bookingStep === 'quotation' ? 'overflow-hidden' : 'overflow-y-auto overflow-x-hidden'}`}>
            <BookingPanel
              onPickupChange={handlePickupChange}
              onDropoffChange={handleDropoffChange}
              onUserLocationDetected={setUserLocation}
              pickupPinMoved={pickupPinned}
              dropoffPinMoved={dropoffPinned}
              onReinstatePickup={reinstatePickup}
              onReinstateDropoff={reinstateDropoff}
              onStepChange={setBookingStep}
              onStopsChange={setStops}
              onQuoteSelected={setSelectedQuote}
              onTripTypeChange={setTripType}
              onShuttleVehiclesChange={setShuttleVehicles}
              onReturnChange={setReturnLoc}
              onCountryCodeChange={setCountryCode}
              onDistanceUnitChange={setDistanceUnit}
              onMultiDayStoreChange={setMultiDayStore}
              onAreaContextChange={setConnectedArea}
              onItineraryLockedChange={setIsItineraryLocked}
            />
          </div>
        </div>

        {/* MIDDLE BLOCK — Map Layer */}
        <div className="flex-1 relative bg-slate-100 dark:bg-slate-800 z-10 flex flex-col overflow-hidden h-[40%] md:h-full rounded-2xl md:rounded-3xl border border-slate-200 dark:border-slate-800 shadow-sm" style={{ minWidth: typeof window !== 'undefined' && window.innerWidth >= 768 && selectedQuote ? '200px' : '300px' }}>
          <div className="absolute inset-0">
            <LiveMapWrapper
              pickup={pickup}
              dropoff={dropoff}
              returnLoc={returnLoc}
              stops={stops}
              tripType={tripType}
              shuttleVehicles={shuttleVehicles}
              multiDayStore={multiDayStore}
              userLocation={userLocation}
              clientPhysicalLocation={clientPhysicalLocation}
              connectedArea={connectedArea}
              onUserLocationDetected={setUserLocation}
              countryCode={countryCode}
              distanceUnit={distanceUnit}
              onPickupMoved={handlePickupMoved}
              onDropoffMoved={handleDropoffMoved}
              onStopMoved={handleStopMoved}
              onRestoreRoute={handleRestoreRoute}
              pinsLocked={bookingStep === "quotation" || isItineraryLocked}
              isVehicleDetailsOpen={!!selectedQuote}
            />
          </div>
        </div>

        {/* RIGHT BLOCK — Vehicle Details */}
        {selectedQuote && (
          <div className="flex-none hidden lg:flex flex-col w-[380px] xl:w-[420px] bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 shadow-sm rounded-2xl md:rounded-3xl z-20 transition-all duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] overflow-hidden animate-in slide-in-from-right-8 fade-in">
            <VehicleDetailsPanel option={selectedQuote} />
          </div>
        )}
      </div>
      </PortalAccessGuard>
    </div>
  )
}
