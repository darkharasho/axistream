import { callReady } from './call-ready.js'
import type { EncoderPreset } from './encoder-presets.js'

export interface ApplyEncoderDeps {
  call: (req: string, params?: object) => Promise<unknown>
  // Retry bounds (OBS rejects profile requests with code 600 briefly after
  // startup). Defaults match callReady; tests pass small values.
  tries?: number
  delayMs?: number
  /** Makes OBS rebuild its outputs (see reloadProfile). Called when the output
   *  mode or stream encoder changed, because OBS only builds the Simple-mode
   *  encoder on an output reset. Without it a changed encoder only takes
   *  effect after OBS restarts. */
  resetOutputs?: () => Promise<boolean>
  /** Reset even if the profile already holds this encoder: a previous reset
   *  failed, so the profile's value no longer matches the encoder OBS built. */
  forceReset?: boolean
}

/** Profile value OBS is running with: the profile's own value, or OBS's
 *  default when the profile never set one. null when it can't be read. */
async function readParam(deps: ApplyEncoderDeps, ready: <T>(fn: () => Promise<T>) => Promise<T>, parameterCategory: string, parameterName: string): Promise<string | null> {
  try {
    const r = await ready(() => deps.call('GetProfileParameter', { parameterCategory, parameterName })) as
      { parameterValue?: string | null; defaultParameterValue?: string | null } | null
    return r?.parameterValue ?? r?.defaultParameterValue ?? null
  } catch {
    return null
  }
}

/** Write the preset into the AxiStream profile's Simple output settings.
 *  Bitrates take effect at the next StartStream. A changed output mode or
 *  encoder also needs an output reset, done through deps.resetOutputs.
 *  Best-effort: returns false on failure and never throws — go-live proceeds
 *  on whatever the profile holds. */
export async function applyEncoderSettings(deps: ApplyEncoderDeps, preset: EncoderPreset): Promise<boolean> {
  const ready = <T>(fn: () => Promise<T>) => callReady(fn, { tries: deps.tries, delayMs: deps.delayMs })
  const set = (parameterCategory: string, parameterName: string, parameterValue: string) =>
    ready(() => deps.call('SetProfileParameter', { parameterCategory, parameterName, parameterValue }))
  try {
    // Read before writing: once set, the profile reports the new value even
    // though OBS is still running the encoder it built at the last reset.
    // An unreadable value counts as changed.
    const mode = await readParam(deps, ready, 'Output', 'Mode')
    const encoder = await readParam(deps, ready, 'SimpleOutput', 'StreamEncoder')
    const changed = deps.forceReset || mode !== 'Simple' || encoder !== preset.streamEncoder
    await set('Output', 'Mode', 'Simple')
    await set('SimpleOutput', 'StreamEncoder', preset.streamEncoder)
    await set('SimpleOutput', 'VBitrate', String(preset.videoBitrateKbps))
    await set('SimpleOutput', 'ABitrate', String(preset.audioBitrateKbps))
    if (changed && deps.resetOutputs) return await deps.resetOutputs()
    return true
  } catch {
    return false
  }
}
