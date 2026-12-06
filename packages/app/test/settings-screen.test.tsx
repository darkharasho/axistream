import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { SettingsScreen } from '../src/renderer/components/SettingsScreen.js'
import type { AppState } from '../src/shared/state.js'
import { DEFAULT_QUALITY, DEFAULT_HOTKEY_STATE } from '../src/shared/state.js'

const axi = {
  repairCapture: vi.fn(),
  connectYouTube: vi.fn(async () => {}),
  disconnectYouTube: vi.fn(async () => {}),
  getSettings: vi.fn(async () => ({ titleTemplate: '', dateFormat: 'YYYY-MM-DD', privacy: 'public' as const, discordWebhookUrl: '', discordMessage: '' })),
  saveSettings: vi.fn(async (p: any) => ({ titleTemplate: '', dateFormat: 'YYYY-MM-DD', privacy: 'public' as const, discordWebhookUrl: '', discordMessage: '', ...p })),
  previewTitle: vi.fn(async () => ''),
  getAudioDevices: vi.fn(async () => []),
  getDesktopDevices: vi.fn(async () => []),
  setDesktopEnabled: vi.fn(async () => {}),
  setDesktopDevice: vi.fn(async () => {}),
  setMicEnabled: vi.fn(async () => {}),
  setMicDevice: vi.fn(async () => {}),
  setGameAudioApps: vi.fn(async () => {}),
  getGameAudioApps: vi.fn(async () => []),
  onAudioLevels: vi.fn(() => () => {}),
  appVersion: vi.fn(async () => '0.1.4'),
  checkForUpdates: vi.fn(async () => {}),
  installUpdate: vi.fn(async () => {}),
  getWhatsNew: vi.fn(async () => ({ version: '0.1.4', notes: null as string | null })),
  setLastSeenVersion: vi.fn(async () => {}),
  onUpdateStatus: vi.fn(() => () => {}),
  setWebcam: vi.fn(async () => {}),
  getWebcamDevices: vi.fn(async () => []),
  getWebcamProps: vi.fn(async () => ({ pixelformats: [], resolutions: [], framerates: [] })),
  setQuality: vi.fn(async () => {}),
  openExternalUrl: vi.fn(async () => true),
}
beforeEach(() => { (globalThis as any).axi = axi; vi.clearAllMocks() })

const base: AppState = {
  phase: 'READY',
  capture: null,
  captureTargets: [],
  stats: null,
  error: null,
  encoder: 'x264',
  videoBitrateKbps: null,
  gpuVendor: 'none',
  platform: 'linux',
  youtube: { connected: false, channel: null },
  settings: { titleTemplate: '', dateFormat: 'YYYY-MM-DD', privacy: 'public', discordWebhookUrl: '', discordMessage: '', recordDir: '' },
  audio: { desktopEnabled: true, desktopDevice: null, micEnabled: false, micDevice: null, gameAudioApps: [] },
  masks: [],
  gameAudioPlugin: { status: 'missing', error: null },
  blurPlugin: { status: 'missing', error: null },
  maskStyle: 'box',
  ptt: { available: false, enabled: false, active: false, error: null, mode: null, keyName: 'F18', keyCode: 188, modifier: null }, windowFitted: false, masksVisible: true, liveUnconfirmed: false, watchUrl: null, webcam: { enabled: false, deviceId: null, deviceLabel: null, corner: 'br', sizePct: 0.22, mirrored: false, mode: null, available: true },
  quality: { ...DEFAULT_QUALITY },
  recording: { active: false, startedAt: null, dir: '', lastPath: null, error: null }, audioTestActive: false, summary: null, hotkeys: DEFAULT_HOTKEY_STATE, showWelcome: false,
  cageMissing: false,
}

describe('SettingsScreen', () => {
  it('mounts the quality panel with its resolved summary', async () => {
    render(<SettingsScreen state={{ ...base, encoder: 'NVENC', videoBitrateKbps: 24000, capture: { sourceLabel: 'GW2', width: 3440, height: 1440, outputWidth: 3440, outputHeight: 1440, fps: 60 } }} axi={axi as any} onRunSetup={() => {}} />)
    await waitFor(() => expect(axi.appVersion).toHaveBeenCalled())
    const chips = document.querySelector('.quality-chips')!
    expect(chips).toHaveTextContent('Auto')
    expect(chips).toHaveTextContent('1440p60')
    expect(chips).toHaveTextContent('NVENC')
  })

  // The panel this branch adds. Its own behaviour is
  // appearance-settings.test.tsx's job; this only proves SettingsScreen still
  // carries the section — the same split the Quality panel uses above.
  it('mounts the appearance panel', async () => {
    render(<SettingsScreen state={base} axi={axi as any} onRunSetup={() => {}} />)
    await waitFor(() => expect(axi.appVersion).toHaveBeenCalled())
    expect(screen.getByRole('heading', { name: /appearance/i })).toBeTruthy()
    expect(document.querySelectorAll('.accent-swatch').length).toBeGreaterThan(0)
  })

  it('offers Re-set up capture', async () => {
    render(<SettingsScreen state={base} axi={axi as any} onRunSetup={() => {}} />)
    await waitFor(() => expect(axi.appVersion).toHaveBeenCalled())
    fireEvent.click(screen.getByRole('button', { name: /re-set up capture/i }))
    expect(axi.repairCapture).toHaveBeenCalledOnce()
    await waitFor(() => expect(axi.getSettings).toHaveBeenCalled())
  })
})
