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
const SOUND_SETTINGS_STORAGE_KEY = 'trading-timer-sound-settings'
const VOLUME_STORAGE_KEY = 'trading-timer-volume'

type SoundChoice =
  | 'none'
  | 'builtin:click'
  | 'builtin:pings-2'
  | 'builtin:pings-3'
  | 'builtin:bell'
  | 'builtin:gong'
  | 'builtin:deep-bell'
  | 'builtin:horn'
  | `file:${string}`

const DEFAULT_SOUND_SETTINGS: Record<Timeframe, SoundChoice> = {
  M1: 'file:/audio/spuds-grandpa/M1.mp3',
  M2: 'file:/audio/spuds-grandpa/M2.mp3',
  M3: 'file:/audio/spuds-grandpa/M3.mp3',
  M5: 'file:/audio/spuds-grandpa/M5.mp3',
  M15: 'file:/hawk.mp3',
  M30: 'file:/raven.mp3',
  H1: 'file:/audio/spuds-grandpa/H1.mp3',
  H3: 'none',
  H4: 'file:/audio/spuds-grandpa/H4.mp3',
}

const BUILTIN_SOUND_OPTIONS: { value: SoundChoice; label: string }[] = [
  { value: 'none', label: 'Not selected' },
  { value: 'builtin:click', label: 'Built-in: Click' },
  { value: 'builtin:pings-2', label: 'Built-in: 2 pings' },
  { value: 'builtin:pings-3', label: 'Built-in: 3 pings' },
  { value: 'builtin:bell', label: 'Built-in: Bell' },
  { value: 'builtin:gong', label: 'Built-in: Gong' },
  { value: 'builtin:deep-bell', label: 'Built-in: Deep bell' },
  { value: 'builtin:horn', label: 'Built-in: Horn' },
]

const AUDIO_FILE_OPTIONS: { value: SoundChoice; label: string }[] = [
  { value: 'file:/hawk.mp3', label: 'File: hawk.mp3' },
  { value: 'file:/raven.mp3', label: 'File: raven.mp3' },
  { value: 'file:/audio/andrew/H1.mp3', label: 'Andrew: H1' },
  { value: 'file:/audio/andrew/H4 - H1 - M30 - M15 (excited).mp3', label: 'Andrew: H4 - H1 - M30 - M15 (excited)' },
  { value: 'file:/audio/andrew/H4 - H1 - M30 - M15.mp3', label: 'Andrew: H4 - H1 - M30 - M15' },
  { value: 'file:/audio/andrew/M1.mp3', label: 'Andrew: M1' },
  { value: 'file:/audio/andrew/M15.mp3', label: 'Andrew: M15' },
  { value: 'file:/audio/andrew/M2 - M1.mp3', label: 'Andrew: M2 - M1' },
  { value: 'file:/audio/andrew/M2.mp3', label: 'Andrew: M2' },
  { value: 'file:/audio/andrew/M3 - M1.mp3', label: 'Andrew: M3 - M1' },
  { value: 'file:/audio/andrew/M3 - M2 - M1.mp3', label: 'Andrew: M3 - M2 - M1' },
  { value: 'file:/audio/andrew/M3.mp3', label: 'Andrew: M3' },
  { value: 'file:/audio/andrew/M30.mp3', label: 'Andrew: M30' },
  { value: 'file:/audio/andrew/M5.mp3', label: 'Andrew: M5' },
  { value: 'file:/audio/spuds-grandpa/H1.mp3', label: 'Spuds Grandpa: H1' },
  { value: 'file:/audio/spuds-grandpa/H4.mp3', label: 'Spuds Grandpa: H4' },
  { value: 'file:/audio/spuds-grandpa/M1.mp3', label: 'Spuds Grandpa: M1' },
  { value: 'file:/audio/spuds-grandpa/M15.mp3', label: 'Spuds Grandpa: M15' },
  { value: 'file:/audio/spuds-grandpa/M2.mp3', label: 'Spuds Grandpa: M2' },
  { value: 'file:/audio/spuds-grandpa/M3 - M2.mp3', label: 'Spuds Grandpa: M3 - M2' },
  { value: 'file:/audio/spuds-grandpa/M3.mp3', label: 'Spuds Grandpa: M3' },
  { value: 'file:/audio/spuds-grandpa/M30.mp3', label: 'Spuds Grandpa: M30' },
  { value: 'file:/audio/spuds-grandpa/M5.mp3', label: 'Spuds Grandpa: M5' },
]

const SOUND_OPTIONS = [...BUILTIN_SOUND_OPTIONS, ...AUDIO_FILE_OPTIONS]
const SOUND_OPTION_VALUES = new Set(SOUND_OPTIONS.map(option => option.value))
const DEFAULT_VOLUME = 0.7

function isSoundChoice(value: unknown): value is SoundChoice {
  return typeof value === 'string' && SOUND_OPTION_VALUES.has(value as SoundChoice)
}

function loadVolume(): number {
  try {
    const raw = localStorage.getItem(VOLUME_STORAGE_KEY)
    if (!raw) return DEFAULT_VOLUME
    const value = Number(raw)
    if (Number.isFinite(value) && value >= 0 && value <= 1) return value
  } catch {
    return DEFAULT_VOLUME
  }
  return DEFAULT_VOLUME
}

function loadSoundSettings(): Record<Timeframe, SoundChoice> {
  const result = { ...DEFAULT_SOUND_SETTINGS }
  try {
    const raw = localStorage.getItem(SOUND_SETTINGS_STORAGE_KEY)
    if (!raw) return result
    const saved: unknown = JSON.parse(raw)
    if (saved && typeof saved === 'object') {
      for (const tf of TIMEFRAMES) {
        const value = (saved as Record<string, unknown>)[tf]
        if (isSoundChoice(value)) result[tf] = value
      }
    }
  } catch {
    return result
  }
  return result
}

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
  destination: AudioNode = ctx.destination,
) {
  const peak = Math.max(0.0001, volume)
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, at)
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, at + duration)
  }
  gain.gain.setValueAtTime(0.0001, at)
  gain.gain.exponentialRampToValueAtTime(peak, at + 0.01)
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)
  osc.connect(gain)
  gain.connect(destination)
  osc.start(at)
  osc.stop(at + duration + 0.02)
}

function playClick(ctx: AudioContext, volume: number, destination: AudioNode = ctx.destination) {
  const now = ctx.currentTime
  tone(ctx, 1600, now, 0.14, 0.32 * volume, 'triangle', undefined, destination)
  tone(ctx, 900, now + 0.02, 0.1, 0.16 * volume, 'sine', undefined, destination)
}

function playPings(ctx: AudioContext, volume: number, count: number, freq: number, gap: number, ascending: boolean, destination: AudioNode = ctx.destination) {
  const now = ctx.currentTime
  for (let i = 0; i < count; i++) {
    tone(ctx, ascending ? freq + i * 220 : freq, now + i * gap, 0.18, 0.3 * volume, 'sine', undefined, destination)
  }
}

function playBell(ctx: AudioContext, volume: number, destination: AudioNode = ctx.destination) {
  const now = ctx.currentTime
  tone(ctx, 1046, now, 0.8, 0.18 * volume, 'sine', undefined, destination)
  tone(ctx, 1568, now, 0.55, 0.08 * volume, 'sine', undefined, destination)
  tone(ctx, 2093, now, 0.35, 0.04 * volume, 'sine', undefined, destination)
}

function playBuffer(ctx: AudioContext, buffer: AudioBuffer | null, volume: number) {
  if (!buffer) return
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  gain.gain.value = volume
  source.buffer = buffer
  source.connect(gain)
  gain.connect(ctx.destination)
  source.start()
}

function startBufferPlayback(ctx: AudioContext, buffer: AudioBuffer, volume: number) {
  const source = ctx.createBufferSource()
  const gain = ctx.createGain()
  gain.gain.value = volume
  source.buffer = buffer
  source.connect(gain)
  gain.connect(ctx.destination)
  source.start()
  return { source, gain }
}

function soundFilePath(choice: SoundChoice): string | null {
  return choice.startsWith('file:/')
    ? `${import.meta.env.BASE_URL}${choice.slice('file:/'.length)}`
    : null
}

function playGong(ctx: AudioContext, volume: number, destination: AudioNode = ctx.destination) {
  const now = ctx.currentTime
  tone(ctx, 110, now, 1.8, 0.2 * volume, 'triangle', undefined, destination)
  tone(ctx, 165, now, 1.5, 0.1 * volume, 'sine', undefined, destination)
  tone(ctx, 220, now, 1.2, 0.05 * volume, 'sine', undefined, destination)
}

function playDeepBell(ctx: AudioContext, volume: number, destination: AudioNode = ctx.destination) {
  const now = ctx.currentTime
  tone(ctx, 220, now, 1.4, 0.2 * volume, 'sine', undefined, destination)
  tone(ctx, 330, now, 1.1, 0.09 * volume, 'sine', undefined, destination)
  tone(ctx, 440, now, 0.8, 0.04 * volume, 'sine', undefined, destination)
}

function playHorn(ctx: AudioContext, volume: number, destination: AudioNode = ctx.destination) {
  const now = ctx.currentTime
  tone(ctx, 90, now, 2.4, 0.22 * volume, 'sine', 80, destination)
  tone(ctx, 135, now, 2.4, 0.12 * volume, 'sine', 120, destination)
}

function App() {
  const [time, setTime] = useState(() => new Date())
  const [enabled, setEnabled] = useState<Record<Timeframe, boolean>>(loadEnabled)
  const [notices, setNotices] = useState<Notice[]>([])
  const [logOpen, setLogOpen] = useState(false)
  const [showAllLogs, setShowAllLogs] = useState(loadShowAllLogs)
  const [logSettingsOpen, setLogSettingsOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<'sounds'>('sounds')
  const [closeOffsets, setCloseOffsets] = useState<CloseOffsets>(loadCloseOffsets)
  const [draftOffsets, setDraftOffsets] = useState<CloseOffsets>(closeOffsets)
  const [hiddenLogFrames, setHiddenLogFrames] = useState<HiddenLogFrames>(loadHiddenLogFrames)
  const [draftHiddenLogFrames, setDraftHiddenLogFrames] = useState<HiddenLogFrames>(hiddenLogFrames)
  const [soundSettings, setSoundSettings] = useState<Record<Timeframe, SoundChoice>>(loadSoundSettings)
  const [draftSoundSettings, setDraftSoundSettings] = useState<Record<Timeframe, SoundChoice>>(soundSettings)
  const [volume, setVolume] = useState(loadVolume)
  const [draftVolume, setDraftVolume] = useState(volume)
  const [panelHeight, setPanelHeight] = useState(loadPanelHeight)
  const resizeStart = useRef<{ y: number; height: number } | null>(null)
  const prevBlocks = useRef<Partial<Record<Timeframe, number>>>({})
  const audioCtx = useRef<AudioContext | null>(null)
  const audioBuffers = useRef<Record<string, AudioBuffer>>({})
  const volumePreviewAudio = useRef<HTMLAudioElement | null>(null)
  const previewBufferSource = useRef<AudioBufferSourceNode | null>(null)
  const previewGainNode = useRef<GainNode | null>(null)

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

  useEffect(() => {
    localStorage.setItem(SOUND_SETTINGS_STORAGE_KEY, JSON.stringify(soundSettings))
  }, [soundSettings])

  useEffect(() => {
    localStorage.setItem(VOLUME_STORAGE_KEY, String(volume))
  }, [volume])

  const getAudioContext = useCallback(async () => {
    try {
      if (!audioCtx.current) audioCtx.current = new AudioContext()
      const ctx = audioCtx.current
      if (ctx.state === 'suspended') await ctx.resume()
      return ctx
    } catch {
      return null
    }
  }, [])

  const loadAudioBuffer = useCallback(async (path: string) => {
    const cached = audioBuffers.current[path]
    if (cached) return cached
    const ctx = await getAudioContext()
    if (!ctx) return null
    try {
      const response = await fetch(path)
      const buffer = await ctx.decodeAudioData(await response.arrayBuffer())
      audioBuffers.current[path] = buffer
      return buffer
    } catch {
      return null
    }
  }, [getAudioContext])

  const prepareAudio = useCallback(async () => {
    const paths = new Set<string>()
    for (const choice of Object.values(soundSettings)) {
      const path = soundFilePath(choice)
      if (path) paths.add(path)
    }
    await Promise.all([...paths].map(path => loadAudioBuffer(path)))
  }, [soundSettings, loadAudioBuffer])

  const stopPreviewSound = useCallback(() => {
    const source = previewBufferSource.current
    if (source) {
      try { source.stop() } catch { /* already stopped */ }
      try { source.disconnect() } catch { /* noop */ }
      previewBufferSource.current = null
    }
    const gain = previewGainNode.current
    if (gain) {
      try { gain.disconnect() } catch { /* noop */ }
      previewGainNode.current = null
    }
    const audio = volumePreviewAudio.current
    if (audio) {
      audio.pause()
      audio.currentTime = 0
    }
  }, [])

  const playSoundChoice = useCallback(async (choice: SoundChoice, level = volume, options?: { preview?: boolean }) => {
    if (choice === 'none') return

    const preview = options?.preview ?? false
    const ctx = await getAudioContext()
    if (!ctx) return

    if (preview) stopPreviewSound()

    const path = soundFilePath(choice)
    if (path) {
      const buffer = await loadAudioBuffer(path)
      if (!buffer) return
      if (preview) {
        const playback = startBufferPlayback(ctx, buffer, level)
        previewBufferSource.current = playback.source
        previewGainNode.current = playback.gain
        playback.source.onended = () => {
          if (previewBufferSource.current === playback.source) {
            previewBufferSource.current = null
            previewGainNode.current = null
          }
        }
      } else {
        playBuffer(ctx, buffer, level)
      }
      return
    }

    // Built-in previews use the shared AudioContext, so stop any prior preview playback.
    // Candle-close notifications do not use preview mode and intentionally overlap when due.
    let destination: AudioNode = ctx.destination
    if (preview) {
      const gain = ctx.createGain()
      gain.gain.value = 1
      gain.connect(ctx.destination)
      previewGainNode.current = gain
      destination = gain
    }

    switch (choice) {
      case 'builtin:click': playClick(ctx, level, destination); break
      case 'builtin:pings-2': playPings(ctx, level, 2, 1100, 0.18, false, destination); break
      case 'builtin:pings-3': playPings(ctx, level, 3, 1000, 0.18, true, destination); break
      case 'builtin:bell': playBell(ctx, level, destination); break
      case 'builtin:gong': playGong(ctx, level, destination); break
      case 'builtin:deep-bell': playDeepBell(ctx, level, destination); break
      case 'builtin:horn': playHorn(ctx, level, destination); break
    }
  }, [getAudioContext, loadAudioBuffer, stopPreviewSound, volume])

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

    void playSoundChoice(soundSettings[tf])
  }, [playSoundChoice, soundSettings])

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

  const openLogSettings = () => {
    setDraftOffsets(closeOffsets)
    setDraftHiddenLogFrames(hiddenLogFrames)
    setLogSettingsOpen(true)
  }

  const applyLogSettings = () => {
    setCloseOffsets(draftOffsets)
    setHiddenLogFrames(draftHiddenLogFrames)
    prevBlocks.current.H3 = closeKey('H3', new Date(), draftOffsets)
    prevBlocks.current.H4 = closeKey('H4', new Date(), draftOffsets)
    setLogSettingsOpen(false)
  }

  const resetLogSettings = () => {
    if (!window.confirm('Are you sure you want to reset log settings to defaults?')) return
    const defaults = { ...DEFAULT_CLOSE_OFFSETS }
    const hidden = { ...DEFAULT_HIDDEN_LOG_FRAMES }
    setDraftOffsets(defaults)
    setDraftHiddenLogFrames(hidden)
    setCloseOffsets(defaults)
    setHiddenLogFrames(hidden)
    prevBlocks.current.H3 = closeKey('H3', new Date(), defaults)
    prevBlocks.current.H4 = closeKey('H4', new Date(), defaults)
    setLogSettingsOpen(false)
  }

  const openSettings = () => {
    setDraftSoundSettings(soundSettings)
    setDraftVolume(volume)
    setSettingsTab('sounds')
    setSettingsOpen(true)
  }

  const closeSettings = () => {
    stopPreviewSound()
    setSettingsOpen(false)
  }

  const applySettings = () => {
    stopPreviewSound()
    setSoundSettings(draftSoundSettings)
    setVolume(draftVolume)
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
              onClick={openLogSettings}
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
      {logSettingsOpen && (
        <div id="settings-modal" onClick={() => setLogSettingsOpen(false)}>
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
                onClick={() => setLogSettingsOpen(false)}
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
              <button className="settings-reset" onClick={resetLogSettings}>Reset to defaults</button>
              <button className="settings-apply" onClick={applyLogSettings}>Apply</button>
            </div>
          </div>
        </div>
      )}
      {settingsOpen && (
        <div id="settings-modal" onClick={closeSettings}>
          <div
            className="settings-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Settings"
            onClick={event => event.stopPropagation()}
          >
            <div className="settings-header">
              <span>Settings</span>
              <button
                className="settings-close"
                aria-label="Close settings"
                onClick={closeSettings}
              >
                ×
              </button>
            </div>
            <div className="settings-tabs">
              <button
                className={`settings-tab${settingsTab === 'sounds' ? ' active' : ''}`}
                onClick={() => setSettingsTab('sounds')}
              >
                Sounds
              </button>
            </div>
            {settingsTab === 'sounds' && (
              <div className="sound-settings">
                <div className="volume-row">
                  <label className="sound-label" htmlFor="notification-volume">Volume</label>
                  <input
                    id="notification-volume"
                    className="volume-slider"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={Math.round(draftVolume * 100)}
                    onChange={event => {
                      const next = Number(event.target.value) / 100
                      setDraftVolume(next)
                      stopPreviewSound()
                      const audio = volumePreviewAudio.current ?? new Audio(`${import.meta.env.BASE_URL}hawk.mp3`)
                      volumePreviewAudio.current = audio
                      audio.volume = next
                      audio.currentTime = 0
                      void audio.play().catch(() => undefined)
                    }}
                  />
                  <span className="volume-value">{Math.round(draftVolume * 100)}%</span>
                </div>
                {TIMEFRAMES.map(tf => (
                  <div className="sound-row" key={tf}>
                    <label className="sound-label" htmlFor={`sound-${tf}`}>{tf}</label>
                    <select
                      id={`sound-${tf}`}
                      className="sound-select"
                      value={draftSoundSettings[tf]}
                      onChange={event => {
                        const value = event.target.value
                        if (!isSoundChoice(value)) return
                        setDraftSoundSettings(current => ({ ...current, [tf]: value }))
                      }}
                    >
                      {SOUND_OPTIONS.map(option => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                    <button
                      className="sound-play"
                      aria-label={`Play ${tf} sound`}
                      title="Play"
                      onClick={() => void playSoundChoice(draftSoundSettings[tf], draftVolume, { preview: true })}
                    >
                      ▶
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="settings-actions">
              <div />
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
        <div id="main-actions">
          <button onClick={openSettings}>Settings</button>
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
