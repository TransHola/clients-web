"use client"

import * as React from "react"
import { createPortal } from "react-dom"
import {
  formatSmartWaitDuration,
  parseSmartWaitDurationInput,
  stepSmartWaitDuration,
} from "@/lib/schedule-utils"

interface SmartWaitStepperProps {
  valueMin: number
  minFloor?: number
  maxCeil?: number
  onChange: (nextMin: number) => void
  ariaLabel?: string
  tooltipLabel?: string
}

const PRESET_MINUTES = [2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 300, 360]

export function SmartWaitStepper({
  valueMin,
  minFloor = 10,
  maxCeil = 720,
  onChange,
  ariaLabel = "Waiting duration",
  tooltipLabel,
}: SmartWaitStepperProps) {
  const resolvedTooltip = tooltipLabel || ariaLabel || "Waiting duration"
  const safeMins = Math.max(minFloor, Math.round(Number(valueMin) || minFloor))
  const autoUnit: "min" | "hr" = safeMins >= 60 ? "hr" : "min"

  const [isEditing, setIsEditing] = React.useState(false)
  const [isHovered, setIsHovered] = React.useState(false)
  const [hoverRect, setHoverRect] = React.useState<{ top: number; centerX: number } | null>(null)
  const [unitHint, setUnitHint] = React.useState<"min" | "hr">(autoUnit)
  const [draftText, setDraftText] = React.useState("")
  const [popoverRect, setPopoverRect] = React.useState<{ top: number; left: number } | null>(null)

  const containerRef = React.useRef<HTMLDivElement | null>(null)
  const popoverRef = React.useRef<HTMLDivElement | null>(null)
  const inputRef = React.useRef<HTMLInputElement | null>(null)

  const formatEditableDraft = React.useCallback((mins: number, mode: "min" | "hr") => {
    if (mode === "min") return String(mins)
    if (mins % 60 === 0) return String(mins / 60)
    if (mins % 30 === 0) return String(mins / 60)
    const h = Math.floor(mins / 60)
    const m = mins % 60
    return h > 0 ? `${h}h ${m}m` : `${m}m`
  }, [])

  const updateAnchorPosition = React.useCallback(() => {
    if (!containerRef.current || typeof window === "undefined") return
    const rect = containerRef.current.getBoundingClientRect()
    const popoverWidth = 228
    const clampedLeft = Math.max(
      8,
      Math.min(rect.right - popoverWidth, window.innerWidth - popoverWidth - 8)
    )
    const spaceBelow = window.innerHeight - rect.bottom
    const top = spaceBelow < 185 ? Math.max(8, rect.top - 166) : rect.bottom + 6
    setPopoverRect({ top, left: clampedLeft })
  }, [])

  const openEditor = () => {
    const mode: "min" | "hr" = safeMins >= 60 ? "hr" : "min"
    setUnitHint(mode)
    setDraftText(formatEditableDraft(safeMins, mode))
    setIsEditing(true)
    requestAnimationFrame(() => {
      updateAnchorPosition()
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  }

  const commitDraft = React.useCallback(
    (overrideText?: string, overrideUnit?: "min" | "hr") => {
      const parsed = parseSmartWaitDurationInput(
        overrideText !== undefined ? overrideText : draftText,
        overrideUnit || unitHint,
        minFloor,
        maxCeil
      )
      if (parsed !== null && parsed !== safeMins) {
        onChange(parsed)
      }
      setIsEditing(false)
    },
    [draftText, maxCeil, minFloor, onChange, safeMins, unitHint]
  )

  React.useEffect(() => {
    if (!isEditing) return
    updateAnchorPosition()

    const handleOutside = (ev: MouseEvent) => {
      const target = ev.target as Node | null
      if (
        target &&
        !containerRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      ) {
        commitDraft()
      }
    }
    const handleScrollOrResize = () => updateAnchorPosition()

    document.addEventListener("mousedown", handleOutside)
    window.addEventListener("scroll", handleScrollOrResize, true)
    window.addEventListener("resize", handleScrollOrResize)
    return () => {
      document.removeEventListener("mousedown", handleOutside)
      window.removeEventListener("scroll", handleScrollOrResize, true)
      window.removeEventListener("resize", handleScrollOrResize)
    }
  }, [commitDraft, isEditing, updateAnchorPosition])

  const handleStep = (dir: 1 | -1) => {
    const next = stepSmartWaitDuration(safeMins, dir, minFloor, maxCeil)
    onChange(next)
    if (isEditing) {
      const nextMode: "min" | "hr" = next >= 60 ? "hr" : "min"
      setUnitHint(nextMode)
      setDraftText(formatEditableDraft(next, nextMode))
    }
  }

  const handleUnitSwitch = (nextMode: "min" | "hr") => {
    setUnitHint(nextMode)
    setDraftText(formatEditableDraft(safeMins, nextMode))
    requestAnimationFrame(() => {
      inputRef.current?.focus()
      inputRef.current?.select()
    })
  }

  // Decompose human display tokens when not editing
  const isHourDisplay = safeMins >= 60
  const hoursPart = Math.floor(safeMins / 60)
  const minsRemainder = safeMins % 60

  const visiblePresets = PRESET_MINUTES.filter((p) => p >= minFloor && p <= maxCeil).slice(0, 8)

  return (
    <div
      ref={containerRef}
      aria-label={resolvedTooltip}
      title={resolvedTooltip}
      onMouseEnter={() => {
        if (containerRef.current && typeof window !== "undefined") {
          const r = containerRef.current.getBoundingClientRect()
          setHoverRect({ top: Math.max(8, r.top - 8), centerX: r.left + r.width / 2 })
        }
        setIsHovered(true)
      }}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        height: "30px",
        padding: "0 4px 0 8px",
        borderRadius: "8px",
        border: isEditing ? "1.5px solid #7c3aed" : "1.5px solid #ddd6fe",
        background: "#ffffff",
        boxSizing: "border-box",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        width: "126px",
        boxShadow: isEditing ? "0 0 0 3px rgba(124, 58, 237, 0.12)" : "0 1px 2px rgba(124, 58, 237, 0.06)",
        transition: "border-color 0.15s ease, box-shadow 0.15s ease",
      }}
    >
      {isEditing ? (
        <div style={{ display: "flex", alignItems: "center", flex: 1, minWidth: 0, gap: "2px" }}>
          <input
            ref={inputRef}
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault()
                commitDraft()
              } else if (e.key === "Escape") {
                e.preventDefault()
                setIsEditing(false)
              }
            }}
            style={{
              width: "52px",
              border: "none",
              outline: "none",
              fontSize: "11.5px",
              fontWeight: 800,
              color: "#0f172a",
              background: "transparent",
              textAlign: "center",
              padding: 0,
            }}
          />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleUnitSwitch(unitHint === "hr" ? "min" : "hr")}
            title="Switch input mode between hours and minutes"
            style={{
              padding: "1px 4px",
              borderRadius: "4px",
              fontSize: "9.5px",
              fontWeight: 800,
              border: "none",
              cursor: "pointer",
              background: "#f5f3ff",
              color: "#7c3aed",
              lineHeight: 1.2,
              flexShrink: 0,
            }}
          >
            {unitHint}
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={openEditor}
          title={resolvedTooltip}
          style={{
            display: "flex",
            alignItems: "baseline",
            justifyContent: "center",
            gap: "3px",
            flex: 1,
            minWidth: 0,
            height: "100%",
            border: "none",
            background: "transparent",
            cursor: "pointer",
            padding: "0 2px",
            whiteSpace: "nowrap",
          }}
        >
          {!isHourDisplay ? (
            <>
              <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a" }}>{safeMins}</span>
              <span style={{ fontSize: "10px", fontWeight: 800, color: "#7c3aed" }}>min</span>
            </>
          ) : minsRemainder === 0 ? (
            <>
              <span style={{ fontSize: "12px", fontWeight: 800, color: "#0f172a" }}>{hoursPart}</span>
              <span style={{ fontSize: "10px", fontWeight: 800, color: "#7c3aed" }}>hr</span>
            </>
          ) : (
            <span style={{ fontSize: "11.5px", fontWeight: 800, color: "#0f172a", letterSpacing: "-0.1px" }}>
              {hoursPart}
              <span style={{ fontSize: "10px", color: "#7c3aed", marginRight: "2px" }}>h</span>
              {minsRemainder}
              <span style={{ fontSize: "10px", color: "#7c3aed" }}>m</span>
            </span>
          )}
        </button>
      )}

      <div style={{ display: "flex", alignItems: "center", gap: "2px", flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => handleStep(-1)}
          disabled={safeMins <= minFloor}
          title={`${resolvedTooltip} — decrease`}
          style={{
            width: "20px",
            height: "20px",
            borderRadius: "50%",
            background: safeMins <= minFloor ? "#f1f5f9" : "#ede9fe",
            border: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: safeMins <= minFloor ? "not-allowed" : "pointer",
            color: safeMins <= minFloor ? "#94a3b8" : "#5b21b6",
            fontSize: "14px",
            lineHeight: 1,
            fontWeight: 600,
          }}
        >
          −
        </button>
        <button
          type="button"
          onClick={() => handleStep(1)}
          disabled={safeMins >= maxCeil}
          title={`${resolvedTooltip} — increase`}
          style={{
            width: "20px",
            height: "20px",
            borderRadius: "50%",
            background: safeMins >= maxCeil ? "#f1f5f9" : "#ede9fe",
            border: "none",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            cursor: safeMins >= maxCeil ? "not-allowed" : "pointer",
            color: safeMins >= maxCeil ? "#94a3b8" : "#5b21b6",
            fontSize: "14px",
            lineHeight: 1,
            fontWeight: 600,
          }}
        >
          +
        </button>
      </div>

      {isEditing &&
        popoverRect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            ref={popoverRef}
            style={{
              position: "fixed",
              top: `${popoverRect.top}px`,
              left: `${popoverRect.left}px`,
              width: "228px",
              background: "#ffffff",
              borderRadius: "12px",
              border: "1px solid #ddd6fe",
              boxShadow: "0 12px 28px -6px rgba(15, 23, 42, 0.18), 0 4px 10px -3px rgba(124, 58, 237, 0.12)",
              padding: "10px",
              zIndex: 9999,
            }}
          >
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                marginBottom: "8px",
              }}
            >
              <span style={{ fontSize: "10.5px", fontWeight: 800, color: "#334155" }}>
                Quick Wait Duration
              </span>
              <div
                style={{
                  display: "inline-flex",
                  background: "#f1f5f9",
                  borderRadius: "6px",
                  padding: "2px",
                  gap: "2px",
                }}
              >
                {(["min", "hr"] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleUnitSwitch(m)}
                    style={{
                      border: "none",
                      borderRadius: "4px",
                      padding: "2px 7px",
                      fontSize: "10px",
                      fontWeight: 800,
                      cursor: "pointer",
                      background: unitHint === m ? "#7c3aed" : "transparent",
                      color: unitHint === m ? "#ffffff" : "#64748b",
                    }}
                  >
                    {m === "min" ? "Min" : "Hour"}
                  </button>
                ))}
              </div>
            </div>

            <div
              style={{
                display: "grid",
                gridTemplateColumns: "repeat(4, 1fr)",
                gap: "5px",
              }}
            >
              {visiblePresets.map((presetMin) => {
                const active = presetMin === safeMins
                return (
                  <button
                    key={presetMin}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      onChange(presetMin)
                      setIsEditing(false)
                    }}
                    style={{
                      padding: "5px 2px",
                      borderRadius: "7px",
                      border: active ? "1.5px solid #7c3aed" : "1px solid #e2e8f0",
                      background: active ? "#f5f3ff" : "#f8fafc",
                      color: active ? "#6d28d9" : "#334155",
                      fontSize: "10.5px",
                      fontWeight: 800,
                      cursor: "pointer",
                      textAlign: "center",
                    }}
                  >
                    {formatSmartWaitDuration(presetMin)}
                  </button>
                )
              })}
            </div>

            <div
              style={{
                marginTop: "7px",
                fontSize: "9.5px",
                color: "#64748b",
                fontWeight: 600,
                textAlign: "center",
              }}
            >
              Type e.g. <strong>45m</strong>, <strong>2h</strong>, <strong>2.5</strong>, or <strong>2h 30m</strong> + Enter
            </div>
          </div>,
          document.body
        )}

      {isHovered &&
        !isEditing &&
        hoverRect &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="tooltip"
            style={{
              position: "fixed",
              top: `${hoverRect.top}px`,
              left: `${hoverRect.centerX}px`,
              transform: "translate(-50%, -100%)",
              background: "#0f172a",
              color: "#ffffff",
              fontSize: "11px",
              fontWeight: 700,
              letterSpacing: "0.01em",
              padding: "5px 10px",
              borderRadius: "8px",
              boxShadow: "0 8px 20px -4px rgba(15, 23, 42, 0.32)",
              whiteSpace: "nowrap",
              pointerEvents: "none",
              zIndex: 100005,
            }}
          >
            {resolvedTooltip}
            <span
              style={{
                position: "absolute",
                left: "50%",
                bottom: "-4px",
                transform: "translateX(-50%) rotate(45deg)",
                width: "8px",
                height: "8px",
                background: "#0f172a",
              }}
            />
          </div>,
          document.body
        )}
    </div>
  )
}
