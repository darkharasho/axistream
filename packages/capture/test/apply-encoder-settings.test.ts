import { describe, it, expect, vi } from 'vitest'
import { applyEncoderSettings } from '../src/apply-encoder-settings.js'
import { presetFor } from '../src/encoder-presets.js'

// OBS answers GetProfileParameter with the profile's value, or null plus a
// default when the profile never set it.
function obs(loaded: { mode?: string | null; encoder?: string | null; defaults?: { mode?: string; encoder?: string } }) {
  const calls: Array<{ req: string; params?: any }> = []
  const call = vi.fn(async (req: string, params?: any) => {
    calls.push({ req, params })
    if (req === 'GetProfileParameter') {
      if (params.parameterName === 'Mode') return { parameterValue: loaded.mode ?? null, defaultParameterValue: loaded.defaults?.mode ?? 'Simple' }
      if (params.parameterName === 'StreamEncoder') return { parameterValue: loaded.encoder ?? null, defaultParameterValue: loaded.defaults?.encoder ?? null }
    }
    return {}
  })
  return { call, calls }
}

describe('applyEncoderSettings', () => {
  it('writes mode, encoder, and bitrates as profile parameters', async () => {
    const o = obs({ mode: 'Simple', encoder: 'nvenc' })
    const ok = await applyEncoderSettings({ call: o.call }, presetFor('nvenc_h264', 1440, 60))
    expect(ok).toBe(true)
    expect(o.calls.filter((c) => c.req === 'SetProfileParameter').map((c) => c.params)).toEqual([
      { parameterCategory: 'Output', parameterName: 'Mode', parameterValue: 'Simple' },
      { parameterCategory: 'SimpleOutput', parameterName: 'StreamEncoder', parameterValue: 'nvenc' },
      { parameterCategory: 'SimpleOutput', parameterName: 'VBitrate', parameterValue: '24000' },
      { parameterCategory: 'SimpleOutput', parameterName: 'ABitrate', parameterValue: '160' },
    ])
  })

  it('reads the loaded encoder before overwriting it', async () => {
    const o = obs({ mode: 'Simple', encoder: 'nvenc' })
    await applyEncoderSettings({ call: o.call }, presetFor('nvenc_hevc', 1440, 60))
    const firstSet = o.calls.findIndex((c) => c.req === 'SetProfileParameter')
    const reads = o.calls.map((c, i) => ({ c, i })).filter(({ c }) => c.req === 'GetProfileParameter')
    expect(reads).toHaveLength(2)
    expect(reads.every(({ i }) => i < firstSet)).toBe(true)
  })

  it('resets OBS outputs when the stream encoder changed', async () => {
    const o = obs({ mode: 'Simple', encoder: 'nvenc' })
    const resetOutputs = vi.fn(async () => true)
    const ok = await applyEncoderSettings({ call: o.call, resetOutputs }, presetFor('nvenc_hevc', 1440, 60))
    expect(ok).toBe(true)
    expect(resetOutputs).toHaveBeenCalledTimes(1)
    // The reset runs after the new value is written, or OBS rebuilds the old one.
    expect(o.calls.at(-1)?.params?.parameterName).toBe('ABitrate')
  })

  it('compares against OBS default when the profile never set an encoder', async () => {
    const same = obs({ encoder: null, defaults: { encoder: 'nvenc' } })
    const r1 = vi.fn(async () => true)
    await applyEncoderSettings({ call: same.call, resetOutputs: r1 }, presetFor('nvenc_h264', 1080, 60))
    expect(r1).not.toHaveBeenCalled()

    const diff = obs({ encoder: null, defaults: { encoder: 'nvenc' } })
    const r2 = vi.fn(async () => true)
    await applyEncoderSettings({ call: diff.call, resetOutputs: r2 }, presetFor('nvenc_av1', 1080, 60))
    expect(r2).toHaveBeenCalledTimes(1)
  })

  it('does not reset when only the bitrate changed', async () => {
    const o = obs({ mode: 'Simple', encoder: 'nvenc' })
    const resetOutputs = vi.fn(async () => true)
    await applyEncoderSettings({ call: o.call, resetOutputs }, presetFor('nvenc_h264', 720, 30))
    expect(resetOutputs).not.toHaveBeenCalled()
  })

  it('resets when the output mode was not Simple', async () => {
    const o = obs({ mode: 'Advanced', encoder: 'nvenc' })
    const resetOutputs = vi.fn(async () => true)
    await applyEncoderSettings({ call: o.call, resetOutputs }, presetFor('nvenc_h264', 1080, 60))
    expect(resetOutputs).toHaveBeenCalledTimes(1)
  })

  it('resets when forced even if the profile already matches', async () => {
    const o = obs({ mode: 'Simple', encoder: 'nvenc' })
    const resetOutputs = vi.fn(async () => true)
    await applyEncoderSettings({ call: o.call, resetOutputs, forceReset: true }, presetFor('nvenc_h264', 1080, 60))
    expect(resetOutputs).toHaveBeenCalledTimes(1)
  })

  it('treats an unreadable encoder as changed', async () => {
    const call = vi.fn(async (req: string) => {
      if (req === 'GetProfileParameter') throw new Error('nope')
      return {}
    })
    const resetOutputs = vi.fn(async () => true)
    const ok = await applyEncoderSettings({ call, resetOutputs, tries: 1, delayMs: 1 }, presetFor('nvenc_h264', 1080, 60))
    expect(ok).toBe(true)
    expect(resetOutputs).toHaveBeenCalledTimes(1)
  })

  it('returns false when the reset fails', async () => {
    const o = obs({ mode: 'Simple', encoder: 'nvenc' })
    const ok = await applyEncoderSettings({ call: o.call, resetOutputs: async () => false }, presetFor('x264', 1080, 60))
    expect(ok).toBe(false)
  })

  it('returns false (never throws) when calls keep failing', async () => {
    const call = vi.fn(async () => { throw new Error('code 600') })
    const resetOutputs = vi.fn(async () => true)
    const ok = await applyEncoderSettings({ call, tries: 2, delayMs: 1, resetOutputs }, presetFor('x264', 1080, 60))
    expect(ok).toBe(false)
    expect(resetOutputs).not.toHaveBeenCalled()
  })
})
