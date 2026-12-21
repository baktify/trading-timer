import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import './App.css'

const TIMEFRAME_GROUPS = [
  ['M1', 'M2', 'M3', 'M5'],
  ['M15', 'M30'],
  ['H1', 'H3', 'H4'],
] as const

type Timeframe = (typeof TIMEFRAME_GROUPS)[number][number]
const TIMEFRAMES: Timeframe[] = TIMEFRAME_GROUPS.flat()

const DURATIONS: Record<Timeframe, number> = {
  M1: 60_000,
  M2: 120_000,
  M3: 180_000,
  M5: 300_000,
  M15: 900_000,
  M30: 1_800_000,
  H1: 3_600_000,
  H3: 10_800_000,
  H4: 14_400_000,
}

const STORAGE_KEY = 'trading-timer-timeframes'
const CLOSE_OFFSETS_STORAGE_KEY = 'trading-timer-close-offsets'
const HIDDEN_LOG_FRAMES_STORAGE_KEY = 'trading-timer-hidden-log-timeframes'
const LOG_HEIGHT_STORAGE_KEY = 'trading-timer-log-height'
const SHOW_ALL_LOGS_STORAGE_KEY = 'trading-timer-show-all-logs'

type HiddenLogFrames = Record<Timeframe, boolean>

const DEFAULT_HIDDEN_LOG_FRAMES = Object.fromEntries(
  TIMEFRAMES.map(tf => [tf, false]),
) as HiddenLogFrames

interface CloseOffsets {
  H3: number
  H4: number
}

const DEFAULT_CLOSE_OFFSETS: CloseOffsets = { H3: 0, H4: 0 }

function loadCloseOffsets(): CloseOffsets {
  const result = { ...DEFAULT_CLOSE_OFFSETS }
  try {
    const raw = localStorage.getItem(CLOSE_OFFSETS_STORAGE_KEY)
    if (!raw) return result
    const saved: unknown = JSON.parse(raw)
    if (saved && typeof saved === 'object') {
      const h3 = (saved as { H3?: unknown }).H3
      const h4 = (saved as { H4?: unknown }).H4
      if (typeof h3 === 'number' && h3 >= 0 && h3 < 3) result.H3 = h3
      if (typeof h4 === 'number' && h4 >= 0 && h4 < 4) result.H4 = h4
    }
  } catch {
    return result
  }
  return result
}

function loadHiddenLogFrames(): HiddenLogFrames {
  const result = { ...DEFAULT_HIDDEN_LOG_FRAMES }
  try {
    const raw = localStorage.getItem(HIDDEN_LOG_FRAMES_STORAGE_KEY)
    if (!raw) return result
    const saved: unknown = JSON.parse(raw)
    if (Array.isArray(saved)) {
      for (const tf of saved) {
        if (TIMEFRAMES.includes(tf as Timeframe)) {
          result[tf as Timeframe] = true
        }
      }
    }
  } catch {
    return result
  }
  return result
}

function loadShowAllLogs(): boolean {
  try {
    return localStorage.getItem(SHOW_ALL_LOGS_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

function loadPanelHeight(): number {
  const fallback = Math.min(360, window.innerHeight * 0.7)
  try {
    const saved = Number(localStorage.getItem(LOG_HEIGHT_STORAGE_KEY))
    if (!Number.isFinite(saved)) return fallback
    return Math.min(window.innerHeight * 0.9, Math.max(160, saved))
  } catch {
    return fallback
  }
}

function loadEnabled(): Record<Timeframe, boolean> {
  const result = Object.fromEntries(TIMEFRAMES.map(tf => [tf, false])) as Record<Timeframe, boolean>
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return result
    const saved: unknown = JSON.parse(raw)
    if (Array.isArray(saved)) {
      for (const tf of saved) {
        if (TIMEFRAMES.includes(tf as Timeframe)) {
          result[tf as Timeframe] = true
        }
      }
    }
  } catch {
    return result
  }
  return result
}

interface Notice {
  id: string
  text: string
}

interface LogEntry {
  id: string
  time: Date
  closed: Timeframe[]
}

const padTime = (value: number) => String(value).padStart(2, '0')

function firstHourFor(tf: Timeframe, offsets: CloseOffsets): number {
  if (tf === 'H3') return offsets.H3
  if (tf === 'H4') return offsets.H4
  return 0
}

function closeSchedule(tf: Timeframe, firstHour: number): string[] {
  const step = DURATIONS[tf] / 60_000
  const count = 1440 / step
  const times: string[] = []
  for (let index = 0; index < count; index++) {
    const total = (firstHour * 60 + index * step) % 1440
    times.push(`${padTime(Math.floor(total / 60))}:${padTime(total % 60)}:00`)
  }
  return times
}

function closeKey(tf: Timeframe, now: Date, offsets: CloseOffsets): number {
  const step = DURATIONS[tf] / 60_000
  const first = firstHourFor(tf, offsets) * 60
  const minutes = now.getHours() * 60 + now.getMinutes()
  let delta = minutes - first
  if (delta < 0) delta += 1440
  const closure = (first + Math.floor(delta / step) * step) % 1440
  const dayOffset = closure > minutes ? -1 : 0
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate() + dayOffset,
    Math.floor(closure / 60),
    closure % 60,
  ).getTime()
}

function scheduledCloses(now: Date, schedules: Record<Timeframe, string[]>): LogEntry[] {
  const since = now.getTime() - 24 * 60 * 60 * 1000
  const from = new Date(since)
  const firstDay = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const lastDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const groups = new Map<number, Timeframe[]>()

  for (
    const day = new Date(firstDay);
    day.getTime() <= lastDay.getTime();
    day.setDate(day.getDate() + 1)
  ) {
    for (const tf of TIMEFRAMES) {
      for (const value of schedules[tf]) {
        const [hours, minutes] = value.split(':').map(Number)
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hours, minutes).getTime()
        if (at < since || at > now.getTime()) continue
        const current = groups.get(at)
        if (current) current.push(tf)
        else groups.set(at, [tf])
      }
    }
  }

  return [...groups.entries()]
    .sort(([a], [b]) => b - a)
    .map(([at, frames]) => ({
      id: String(at),
      time: new Date(at),
      closed: frames.sort((a, b) => DURATIONS[b] - DURATIONS[a]),
    }))
}

function tone(
  ctx: AudioContext,
  freq: number,
  at: number,
  duration: number,
  volume: number,
  type: OscillatorType = 'sine',
  endFreq?: number,
) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, at + duration)
  }
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  osc.connect(gain)
  gain.connect(ctx.destination)
  osc.start(at)
  osc.stop(at + duration + 0.02)
}

function playClick(ctx: AudioContext) {
  const now = ctx.currentTime
  tone(ctx, 1600, now, 0.14, 0.32, 'triangle')
  tone(ctx, 900, now + 0.02, 0.1, 0.16, 'sine')
}

function playPings(ctx: AudioContext, count: number, freq: number, gap: number, ascending: boolean) {
  const now = ctx.currentTime
  for (let i = 0; i < count; i++) {
    tone(ctx, ascending ? freq + i * 220 : freq, now + i * gap, 0.18, 0.3)
  }
}

function playBell(ctx: AudioContext) {
  const now = ctx.currentTime
  tone(ctx, 1046, now, 0.8, 0.18)
  tone(ctx, 1568, now, 0.55, 0.08)
  tone(ctx, 2093, now, 0.35, 0.04)
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer | null) {
  if (!buffer) return
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(ctx.destination)
  source.start()
}

function playGong(ctx: AudioContext) {
  const now = ctx.currentTime
  tone(ctx, 110, now, 1.8, 0.2, 'triangle')
  tone(ctx, 165, now, 1.5, 0.1)
  tone(ctx, 220, now, 1.2, 0.05)
}

function playDeepBell(ctx: AudioContext) {
  const now = ctx.currentTime
  tone(ctx, 220, now, 1.4, 0.2)
  tone(ctx, 330, now, 1.1, 0.09)
  tone(ctx, 440, now, 0.8, 0.04)
}

function playHorn(ctx: AudioContext) {
  const now = ctx.currentTime
  tone(ctx, 90, now, 2.4, 0.22, 'sine', 80)
  tone(ctx, 135, now, 2.4, 0.12, 'sine', 120)
}

function App() {
  const [time, setTime] = useState(() => new Date())
  const [enabled, setEnabled] = useState<Record<Timeframe, boolean>>(loadEnabled)
  const [notices, setNotices] = useState<Notice[]>([])
  const [logOpen, setLogOpen] = useState(false)
  const [showAllLogs, setShowAllLogs] = useState(loadShowAllLogs)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [closeOffsets, setCloseOffsets] = useState<CloseOffsets>(loadCloseOffsets)
  const [draftOffsets, setDraftOffsets] = useState<CloseOffsets>(closeOffsets)
  const [hiddenLogFrames, setHiddenLogFrames] = useState<HiddenLogFrames>(loadHiddenLogFrames)
  const [draftHiddenLogFrames, setDraftHiddenLogFrames] = useState<HiddenLogFrames>(hiddenLogFrames)
  const [panelHeight, setPanelHeight] = useState(loadPanelHeight)
  const resizeStart = useRef<{ y: number; height: number } | null>(null)
  const prevBlocks = useRef<Partial<Record<Timeframe, number>>>({})
  const audioCtx = useRef<AudioContext | null>(null)
  const hawkBuffer = useRef<AudioBuffer | null>(null)
  const ravenBuffer = useRef<AudioBuffer | null>(null)

  useEffect(() => {
    const active = TIMEFRAMES.filter(tf => enabled[tf])
    localStorage.setItem(STORAGE_KEY, JSON.stringify(active))
  }, [enabled])

  useEffect(() => {
    localStorage.setItem(CLOSE_OFFSETS_STORAGE_KEY, JSON.stringify(closeOffsets))
  }, [closeOffsets])

  useEffect(() => {
    const hidden = TIMEFRAMES.filter(tf => hiddenLogFrames[tf])
    localStorage.setItem(HIDDEN_LOG_FRAMES_STORAGE_KEY, JSON.stringify(hidden))
  }, [hiddenLogFrames])

  useEffect(() => {
    localStorage.setItem(LOG_HEIGHT_STORAGE_KEY, String(panelHeight))
  }, [panelHeight])

  useEffect(() => {
    localStorage.setItem(SHOW_ALL_LOGS_STORAGE_KEY, String(showAllLogs))
  }, [showAllLogs])

  const prepareAudio = useCallback(async () => {
    try {
      if (!audioCtx.current) audioCtx.current = new AudioContext()
      const ctx = audioCtx.current
      if (ctx.state === 'suspended') await ctx.resume()
      if (!hawkBuffer.current) {
        const response = await fetch('/hawk.mp3')
        hawkBuffer.current = await ctx.decodeAudioData(await response.arrayBuffer())
      }
      if (!ravenBuffer.current) {
        const response = await fetch('/raven.mp3')
        ravenBuffer.current = await ctx.decodeAudioData(await response.arrayBuffer())
      }
    } catch {
      return
    }
  }, [])

  useEffect(() => {
    const unlock = () => {
      void prepareAudio()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [prepareAudio])

  const announce = useCallback((tf: Timeframe, closed: Timeframe[]) => {
    const id = crypto.randomUUID()
    const internal = closed.filter(timeframe => timeframe !== tf)
    const text = `${tf} closed${internal.length > 0 ? `\nAlso ${internal.join(', ')}` : ''}`
    setNotices(current => [...current, { id, text }])
    window.setTimeout(() => {
      setNotices(current => current.filter(notice => notice.id !== id))
    }, 20000)

    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      const notification = new Notification('Trading Timer', {
        body: text,
        requireInteraction: true,
      })
      window.setTimeout(() => notification.close(), 20000)
    }

    const ctx = audioCtx.current
    if (!ctx) return
    if (ctx.state === 'suspended') void ctx.resume()

    switch (tf) {
      case 'M1': playClick(ctx); break
      case 'M2': playPings(ctx, 2, 1100, 0.18, false); break
      case 'M3': playPings(ctx, 3, 1000, 0.18, true); break
      case 'M5': playBell(ctx); break
      case 'M15': playBuffer(ctx, hawkBuffer.current); break
      case 'M30': playBuffer(ctx, ravenBuffer.current); break
      case 'H1': playGong(ctx); break
      case 'H3': playDeepBell(ctx); break
      case 'H4': playHorn(ctx); break
    }
  }, [])

  useEffect(() => {
    const id = window.setInterval(() => {
      const now = new Date()
      setTime(now)

      const changed: Timeframe[] = []
      for (const tf of TIMEFRAMES) {
        if (!enabled[tf]) continue
        const block = closeKey(tf, now, closeOffsets)
        const previous = prevBlocks.current[tf]
        prevBlocks.current[tf] = block
        if (previous !== undefined && block !== previous) {
          changed.push(tf)
        }
      }

      if (changed.length > 0) {
        const largest = changed.reduce((a, b) => DURATIONS[a] > DURATIONS[b] ? a : b)
        announce(largest, changed.slice().reverse())
      }
    }, 250)

    return () => window.clearInterval(id)
  }, [enabled, announce, closeOffsets])

  const toggle = async (tf: Timeframe) => {
    const next = !enabled[tf]
    setEnabled(current => ({ ...current, [tf]: next }))

    if (next) {
      prevBlocks.current[tf] = closeKey(tf, new Date(), closeOffsets)
      await prepareAudio()
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission()
      }
    } else {
      delete prevBlocks.current[tf]
    }
  }

  const setAllTimeframes = async (checked: boolean) => {
    setEnabled(Object.fromEntries(TIMEFRAMES.map(tf => [tf, checked])) as Record<Timeframe, boolean>)

    if (checked) {
      const now = new Date()
      for (const tf of TIMEFRAMES) {
        prevBlocks.current[tf] = closeKey(tf, now, closeOffsets)
      }
      await prepareAudio()
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission()
      }
    } else {
      prevBlocks.current = {}
    }
  }

  const toggleFocusMode = async () => {
    const focusFrames: Timeframe[] = ['M1', 'M2', 'M3', 'M5']
    const allOn = focusFrames.every(tf => enabled[tf])
    const next = !allOn
    const now = new Date()

    setEnabled(current => {
      const updated = { ...current }
      for (const tf of focusFrames) updated[tf] = next
      return updated
    })

    if (next) {
      for (const tf of focusFrames) {
        prevBlocks.current[tf] = closeKey(tf, now, closeOffsets)
      }
      await prepareAudio()
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        await Notification.requestPermission()
      }
    } else {
      for (const tf of focusFrames) delete prevBlocks.current[tf]
    }
  }

  const openSettings = () => {
    setDraftOffsets(closeOffsets)
    setDraftHiddenLogFrames(hiddenLogFrames)
    setSettingsOpen(true)
  }

  const applySettings = () => {
    setCloseOffsets(draftOffsets)
    setHiddenLogFrames(draftHiddenLogFrames)
    prevBlocks.current.H3 = closeKey('H3', new Date(), draftOffsets)
    prevBlocks.current.H4 = closeKey('H4', new Date(), draftOffsets)
    setSettingsOpen(false)
  }

  const resetSettings = () => {
    if (!window.confirm('Are you sure you want to reset log settings to defaults?')) return
    const defaults = { ...DEFAULT_CLOSE_OFFSETS }
    const hidden = { ...DEFAULT_HIDDEN_LOG_FRAMES }
    setDraftOffsets(defaults)
    setDraftHiddenLogFrames(hidden)
    setCloseOffsets(defaults)
    setHiddenLogFrames(hidden)
    prevBlocks.current.H3 = closeKey('H3', new Date(), defaults)
    prevBlocks.current.H4 = closeKey('H4', new Date(), defaults)
    setSettingsOpen(false)
  }

  const startResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    resizeStart.current = { y: event.clientY, height: panelHeight }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    const start = resizeStart.current
    if (!start) return
    const max = window.innerHeight * 0.9
    setPanelHeight(Math.min(max, Math.max(160, start.height + event.clientY - start.y)))
  }

  const stopResize = (event: ReactPointerEvent<HTMLDivElement>) => {
    resizeStart.current = null
    event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const schedules = useMemo(
    () => Object.fromEntries(
      TIMEFRAMES.map(tf => [tf, closeSchedule(tf, firstHourFor(tf, closeOffsets))]),
    ) as Record<Timeframe, string[]>,
    [closeOffsets],
  )
  const allCloses = scheduledCloses(time, schedules)
  const recentCloses = showAllLogs
    ? allCloses
    : allCloses
        .map(entry => ({
          ...entry,
          closed: entry.closed.filter(tf => !hiddenLogFrames[tf]),
        }))
        .filter(entry => entry.closed.length > 0)

  return (
    <>
      <button id="log-button" onClick={() => setLogOpen(open => !open)}>Logs</button>
      <div id="log-panel" className={logOpen ? 'open' : ''} style={{ height: panelHeight }}>
        <div className="log-content">
          <div className="log-toolbar">
            <button
              id="show-all-logs-button"
              className={showAllLogs ? 'active' : ''}
              aria-pressed={showAllLogs}
              onClick={() => setShowAllLogs(active => !active)}
            >
              Show all
            </button>
            <button
              id="log-settings-button"
              aria-label="Log settings"
              onClick={openSettings}
            >
              ⚙
            </button>
          </div>
          <div className="log-list">
            {recentCloses.length === 0 ? (
              <div className="log-empty">No closes in the last 24 hours</div>
            ) : (
              recentCloses.map(entry => (
                <div key={entry.id} className="log-entry">
                  <span className="log-time">
                    {entry.time.toLocaleString('en-US', { hour12: false })}
                  </span>
                  <span>{entry.closed.join(', ')}</span>
                </div>
              ))
            )}
          </div>
        </div>
        <div
          id="log-resize"
          onPointerDown={startResize}
          onPointerMove={moveResize}
          onPointerUp={stopResize}
        >
          <span />
          <span />
        </div>
      </div>
      {settingsOpen && (
        <div id="settings-modal" onClick={() => setSettingsOpen(false)}>
          <div
            className="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Log settings"
            onClick={event => event.stopPropagation()}
          >
            <div className="settings-header">
              <span>Log settings</span>
              <button
                className="settings-close"
                aria-label="Close settings"
                onClick={() => setSettingsOpen(false)}
              >
                ×
              </button>
            </div>
            {(['H3', 'H4'] as const).map(tf => (
              <div className="settings-row" key={tf}>
                <label htmlFor={`${tf}-first-close`}>{tf} first close (local)</label>
                <select
                  id={`${tf}-first-close`}
                  value={draftOffsets[tf]}
                  onChange={event => setDraftOffsets(current => ({
                    ...current,
                    [tf]: Number(event.target.value),
                  }))}
                >
                  {Array.from({ length: tf === 'H3' ? 3 : 4 }, (_, hour) => (
                    <option key={hour} value={hour}>{padTime(hour)}:00</option>
                  ))}
                </select>
                <div className="settings-preview">{closeSchedule(tf, draftOffsets[tf]).join(', ')}</div>
              </div>
            ))}
            <div className="settings-section-title">Hide in log</div>
            <div className="checkbox-rows">
              {TIMEFRAME_GROUPS.map(group => (
                <div className="checkbox-row" key={group.join('-')}>
                  {group.map(tf => (
                    <label key={tf} htmlFor={`hide-${tf}`}>
                      <input
                        id={`hide-${tf}`}
                        type="checkbox"
                        checked={draftHiddenLogFrames[tf]}
                        onChange={event => setDraftHiddenLogFrames(current => ({
                          ...current,
                          [tf]: event.target.checked,
                        }))}
                      />
                      {tf}
                    </label>
                  ))}
                </div>
              ))}
            </div>
            <div className="settings-actions">
              <button className="settings-reset" onClick={resetSettings}>Reset to defaults</button>
              <button className="settings-apply" onClick={applySettings}>Apply</button>
            </div>
          </div>
        </div>
      )}
      <div id="app">
        <div id="clock">{time.toLocaleTimeString('en-US', { hour12: false })}</div>
        <div id="date">
          {time.toLocaleDateString('en-US', {
            weekday: 'long',
            year: 'numeric',
            month: 'long',
            day: 'numeric',
          })}
        </div>
        <div id="timeframes">
          {TIMEFRAME_GROUPS.map(group => (
            <div className="tf-row" key={group.join('-')}>
              {group.map(tf => (
                <button
                  key={tf}
                  className={
                    'tf-button' +
                    (tf === 'H1' || tf === 'H3' || tf === 'H4' ? ' tf-hourly' : '') +
                    (tf === 'M15' || tf === 'M30' ? ' tf-major' : '') +
                    (enabled[tf] ? ' active' : '')
                  }
                  onClick={() => void toggle(tf)}
                >
                  {tf}
                </button>
              ))}
            </div>
          ))}
        </div>
        <div id="timeframe-actions">
          <button onClick={() => void setAllTimeframes(true)}>Check all</button>
          <button onClick={() => void setAllTimeframes(false)}>Uncheck all</button>
        </div>
        <div id="focus-actions">
          <button onClick={() => void toggleFocusMode()}>Focus mode</button>
        </div>
        <div id="notices">
          {notices.map(notice => (
            <div key={notice.id} className="notice">
              <span className="notice-text">{notice.text}</span>
              <button
                className="notice-close"
                aria-label="Close notification"
                onClick={() => setNotices(current => current.filter(item => item.id !== notice.id))}
              >
                ×
              </button>
            </div>
          ))}
        </div>
      </div>
    </>
  )
}

export default App
