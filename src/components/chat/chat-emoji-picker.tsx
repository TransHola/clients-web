'use client'

import * as React from 'react'
import { Smile, Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

export interface EmojiEntry {
  emoji: string
  keywords: string
}

interface EmojiCategory {
  id: string
  label: string
  icon: string
  items: EmojiEntry[]
}

const QUICK_REACTIONS = ['👍', '❤️', '🙏', '✅', '👋', '😊', '🚘', '📍', '⭐', '🎉']

const EMOJI_CATEGORIES: EmojiCategory[] = [
  {
    id: 'smileys',
    label: 'Smileys',
    icon: '😊',
    items: [
      { emoji: '😊', keywords: 'smile happy warm polite' },
      { emoji: '😄', keywords: 'grin happy cheerful' },
      { emoji: '😁', keywords: 'beam smile joy' },
      { emoji: '🙂', keywords: 'slight smile friendly' },
      { emoji: '😉', keywords: 'wink friendly' },
      { emoji: '😍', keywords: 'love heart eyes great' },
      { emoji: '🤩', keywords: 'star struck amazing awesome' },
      { emoji: '😎', keywords: 'cool sunglasses smooth vip' },
      { emoji: '🥳', keywords: 'party celebrate welcome' },
      { emoji: '🤗', keywords: 'hug welcome warm' },
      { emoji: '🤔', keywords: 'thinking check question' },
      { emoji: '😅', keywords: 'relief sweat phew' },
      { emoji: '😂', keywords: 'laugh tears funny' },
      { emoji: '😇', keywords: 'halo angel kind' },
      { emoji: '😌', keywords: 'relieved calm peaceful' },
      { emoji: '😮', keywords: 'surprised oh wow' },
      { emoji: '😢', keywords: 'sad sorry tear' },
      { emoji: '🙏', keywords: 'thank you please pray appreciate' },
    ],
  },
  {
    id: 'mobility',
    label: 'Travel & Fleet',
    icon: '🚘',
    items: [
      { emoji: '🚘', keywords: 'car black sedan chauffeur pickup' },
      { emoji: '🚗', keywords: 'car automobile ride' },
      { emoji: '🚙', keywords: 'suv luxury vehicle' },
      { emoji: '🚌', keywords: 'bus charter coach shuttle' },
      { emoji: '🚐', keywords: 'van minibus sprinter shuttle' },
      { emoji: '🚕', keywords: 'taxi cab transfer' },
      { emoji: '📍', keywords: 'pin pickup location dropoff address' },
      { emoji: '🗺️', keywords: 'map route navigation' },
      { emoji: '🧭', keywords: 'compass direction gps' },
      { emoji: '✈️', keywords: 'airplane flight airport terminal' },
      { emoji: '🛫', keywords: 'departure takeoff flight' },
      { emoji: '🛬', keywords: 'arrival landing airport' },
      { emoji: '🧳', keywords: 'luggage baggage suitcase bags' },
      { emoji: '🏨', keywords: 'hotel lobby resort pickup' },
      { emoji: '🛣️', keywords: 'highway road enroute' },
      { emoji: '🚦', keywords: 'traffic light delay' },
      { emoji: '🅿️', keywords: 'parking zone staging' },
      { emoji: '🎫', keywords: 'ticket booking voucher pass' },
      { emoji: '🏁', keywords: 'finish complete arrived destination' },
    ],
  },
  {
    id: 'status',
    label: 'Status & Time',
    icon: '✅',
    items: [
      { emoji: '✅', keywords: 'check confirmed done yes ready' },
      { emoji: '✔️', keywords: 'tick verified ok' },
      { emoji: '⏳', keywords: 'hourglass waiting soon' },
      { emoji: '⏰', keywords: 'alarm clock time reminder schedule' },
      { emoji: '🕒', keywords: 'time clock eta schedule' },
      { emoji: '📅', keywords: 'calendar date booking' },
      { emoji: '🔔', keywords: 'bell notification alert reminder' },
      { emoji: '📌', keywords: 'pin note important' },
      { emoji: '⚠️', keywords: 'warning attention delay notice' },
      { emoji: '🚨', keywords: 'urgent emergency siren priority' },
      { emoji: '🟢', keywords: 'green active online ready' },
      { emoji: '🟡', keywords: 'yellow standby waiting' },
      { emoji: '🔴', keywords: 'red stop cancelled busy' },
      { emoji: '🔄', keywords: 'refresh update change sync' },
      { emoji: '💬', keywords: 'chat message reply' },
      { emoji: '📞', keywords: 'phone call voice contact' },
      { emoji: '📱', keywords: 'mobile app driver phone' },
      { emoji: '📎', keywords: 'attachment file document' },
      { emoji: '🔒', keywords: 'secure lock private verified' },
    ],
  },
  {
    id: 'gestures',
    label: 'Gestures',
    icon: '👋',
    items: [
      { emoji: '👋', keywords: 'wave hello hi welcome bye' },
      { emoji: '🤝', keywords: 'handshake deal partner welcome' },
      { emoji: '👍', keywords: 'thumbs up yes good ok confirm' },
      { emoji: '👏', keywords: 'clap bravo great job' },
      { emoji: '🙌', keywords: 'hands celebrate hooray' },
      { emoji: '👌', keywords: 'ok perfect got it' },
      { emoji: '✌️', keywords: 'peace two great' },
      { emoji: '🤞', keywords: 'fingers crossed hope' },
      { emoji: '💪', keywords: 'strong reliable team' },
      { emoji: '👀', keywords: 'eyes looking checking watching' },
      { emoji: '🫡', keywords: 'salute on it understood' },
      { emoji: '🙋‍♂️', keywords: 'hand waiting passenger here' },
      { emoji: '🙋‍♀️', keywords: 'hand waiting passenger here' },
      { emoji: '👨‍✈️', keywords: 'chauffeur driver captain pilot' },
      { emoji: '🧑‍💼', keywords: 'concierge executive support' },
      { emoji: '👥', keywords: 'group passengers team' },
    ],
  },
  {
    id: 'celebration',
    label: 'Stars & Hearts',
    icon: '⭐',
    items: [
      { emoji: '⭐', keywords: 'star rating 5 five review' },
      { emoji: '🌟', keywords: 'glowing star vip excellence' },
      { emoji: '✨', keywords: 'sparkles clean spotless new' },
      { emoji: '🎉', keywords: 'party celebration congrats' },
      { emoji: '🏆', keywords: 'trophy best winner top' },
      { emoji: '💎', keywords: 'diamond luxury vip premium' },
      { emoji: '🔥', keywords: 'fire hot fast great' },
      { emoji: '❤️', keywords: 'red heart love thanks' },
      { emoji: '💙', keywords: 'blue heart trust transhola' },
      { emoji: '💚', keywords: 'green heart eco verified' },
      { emoji: '🧡', keywords: 'orange heart warm' },
      { emoji: '💯', keywords: '100 hundred perfect score' },
      { emoji: '🎯', keywords: 'target exact accurate' },
      { emoji: '🚀', keywords: 'rocket fast instant launch' },
      { emoji: '☀️', keywords: 'sun morning day weather' },
      { emoji: '🌙', keywords: 'moon night evening transfer' },
    ],
  },
]

const RECENT_STORAGE_KEY = 'transhola_recent_emojis_v1'

export function insertEmojiAtInputCursor(
  inputEl: HTMLInputElement | HTMLTextAreaElement | null | undefined,
  currentValue: string,
  emoji: string,
  onChangeValue: (nextValue: string) => void
) {
  if (!inputEl) {
    onChangeValue(currentValue + emoji)
    return
  }
  const start = typeof inputEl.selectionStart === 'number' ? inputEl.selectionStart : currentValue.length
  const end = typeof inputEl.selectionEnd === 'number' ? inputEl.selectionEnd : currentValue.length
  const next = currentValue.slice(0, start) + emoji + currentValue.slice(end)
  onChangeValue(next)
  const nextCursor = start + emoji.length
  requestAnimationFrame(() => {
    try {
      inputEl.focus()
      inputEl.setSelectionRange(nextCursor, nextCursor)
    } catch {}
  })
}

export interface ChatEmojiPickerProps {
  onSelectEmoji: (emoji: string) => void
  disabled?: boolean
  align?: 'left' | 'right'
  accent?: 'emerald' | 'blue'
  buttonClassName?: string
}

export function ChatEmojiPicker({
  onSelectEmoji,
  disabled = false,
  align = 'left',
  accent = 'emerald',
  buttonClassName = '',
}: ChatEmojiPickerProps) {
  const [open, setOpen] = React.useState(false)
  const [activeTab, setActiveTab] = React.useState<string>('smileys')
  const [search, setSearch] = React.useState('')
  const [recent, setRecent] = React.useState<string[]>([])
  const wrapRef = React.useRef<HTMLDivElement | null>(null)
  const searchInputRef = React.useRef<HTMLInputElement | null>(null)

  React.useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_STORAGE_KEY)
      if (raw) {
        const arr = JSON.parse(raw)
        if (Array.isArray(arr)) setRecent(arr.slice(0, 12))
      }
    } catch {}
  }, [])

  React.useEffect(() => {
    if (!open) return
    const onDocDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDocDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDocDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handlePick = (emoji: string, keepOpen = false) => {
    onSelectEmoji(emoji)
    try {
      const nextRecent = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, 12)
      setRecent(nextRecent)
      window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(nextRecent))
    } catch {}
    if (!keepOpen) {
      setOpen(false)
      setSearch('')
    }
  }

  const trimmedQuery = search.trim().toLowerCase()
  const filteredEntries = React.useMemo(() => {
    if (!trimmedQuery) {
      return EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.items || EMOJI_CATEGORIES[0].items
    }
    const seen = new Set<string>()
    const matches: EmojiEntry[] = []
    for (const cat of EMOJI_CATEGORIES) {
      for (const item of cat.items) {
        if (!seen.has(item.emoji) && (item.keywords.includes(trimmedQuery) || item.emoji === trimmedQuery)) {
          seen.add(item.emoji)
          matches.push(item)
        }
      }
    }
    return matches
  }, [activeTab, trimmedQuery])

  const activeHoverColor =
    accent === 'blue' ? 'hover:text-blue-600' : 'hover:text-emerald-600'
  const activeTabPill =
    accent === 'blue'
      ? 'bg-blue-600 text-white shadow-2xs'
      : 'bg-emerald-600 text-white shadow-2xs'

  return (
    <div ref={wrapRef} className="relative shrink-0">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
        title="Insert Emoji"
        aria-label="Insert Emoji"
        aria-expanded={open}
        className={`rounded-xl w-9 h-9 shrink-0 text-muted-foreground ${activeHoverColor} cursor-pointer ${
          open ? 'bg-muted text-foreground' : ''
        } ${buttonClassName}`}
      >
        <Smile className="w-4 h-4" />
      </Button>

      {open && (
        <div
          className={`absolute bottom-12 ${
            align === 'right' ? 'right-0' : 'left-0'
          } z-[1500] w-[296px] sm:w-[320px] rounded-2xl bg-card border border-border shadow-2xl p-2.5 space-y-2 animate-in fade-in zoom-in-95 duration-150`}
        >
          <div className="flex items-center justify-between gap-0.5 px-1 py-1 rounded-xl bg-muted/50 border border-border/50">
            {QUICK_REACTIONS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={(e) => handlePick(em, e.shiftKey)}
                className="w-7 h-7 rounded-lg hover:bg-background hover:scale-110 transition-transform flex items-center justify-center text-base cursor-pointer"
                title="Click to insert (Shift+Click to insert multiple)"
              >
                {em}
              </button>
            ))}
          </div>

          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search emojis (car, thanks, ok...)"
              className="w-full h-8 pl-8 pr-7 rounded-xl bg-muted/40 border border-border/60 text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-emerald-500"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {!trimmedQuery && (
            <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
              {EMOJI_CATEGORIES.map((cat) => {
                const isAct = activeTab === cat.id
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveTab(cat.id)}
                    className={`px-2 py-1 rounded-lg text-[11px] font-semibold flex items-center gap-1 shrink-0 transition-colors cursor-pointer ${
                      isAct
                        ? activeTabPill
                        : 'bg-muted/40 text-muted-foreground hover:text-foreground hover:bg-muted'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                )
              })}
            </div>
          )}

          {!trimmedQuery && recent.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground px-1">
                Recently Used
              </div>
              <div className="flex items-center flex-wrap gap-0.5 px-0.5">
                {recent.slice(0, 8).map((em) => (
                  <button
                    key={`rec-${em}`}
                    type="button"
                    onClick={(e) => handlePick(em, e.shiftKey)}
                    className="w-8 h-8 rounded-lg hover:bg-muted flex items-center justify-center text-lg transition-transform hover:scale-110 cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="max-h-[176px] overflow-y-auto pr-0.5">
            {filteredEntries.length === 0 ? (
              <div className="py-6 text-center text-xs text-muted-foreground">
                No emojis matching &ldquo;{search}&rdquo;
              </div>
            ) : (
              <div className="grid grid-cols-8 gap-0.5">
                {filteredEntries.map((item) => (
                  <button
                    key={item.emoji}
                    type="button"
                    onClick={(e) => handlePick(item.emoji, e.shiftKey)}
                    title={item.keywords.split(' ').slice(0, 2).join(' ')}
                    className="w-8 h-8 rounded-lg hover:bg-muted flex items-center justify-center text-lg transition-transform hover:scale-110 cursor-pointer"
                  >
                    {item.emoji}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-1 border-t border-border/50 text-[10px] text-muted-foreground px-1">
            <span>Hold Shift to add multiple</span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="font-semibold hover:text-foreground cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
