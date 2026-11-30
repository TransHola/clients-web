"use client"
import dynamic from 'next/dynamic'
import type { PinLocation, StopLocation } from './live-map'
import type { ShuttleHudData } from '@/lib/schedule-utils'

export const LiveMapWrapper = dynamic(
  () => import('./live-map').then((mod) => mod.LiveMap),
  { ssr: false, loading: () => <div style={{ width: '100%', height: '100%', background: '#f1f5f9' }} /> }
) as React.FC<{
  pickup?: any
  dropoff?: any
  returnLoc?: any
  countryCode?: string
  distanceUnit?: string
  stops?: StopLocation[]
  tripType?: string
  shuttleVehicles?: number
  shuttleHud?: ShuttleHudData | null
  multiDayStore?: any[]
  userLocation?: { lat: number; lon: number } | null
  clientPhysicalLocation?: { lat: number; lon: number; displayLabel?: string; buildingName?: string } | null
  connectedArea?: { city?: string; country?: string; countryCode?: string; lat: number; lon: number } | null
  onUserLocationDetected?: (loc: { lat: number; lon: number }) => void
  onClientPhysicalLocationChange?: (loc: { lat: number; lon: number; displayLabel?: string; buildingName?: string }) => void
  onPickupMoved?: (loc: PinLocation) => void
  onDropoffMoved?: (loc: PinLocation) => void
  onStopMoved?: (id: string, loc: PinLocation) => void
  onRestoreRoute?: (pickup: PinLocation, dropoff: PinLocation, stops: StopLocation[]) => void
  pinsLocked?: boolean
  isVehicleDetailsOpen?: boolean
  showRouteCard?: boolean
}>

