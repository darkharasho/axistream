import { callReady } from './call-ready.js'

export interface ProfileDeps {
  call: <T = unknown>(req: string, params?: object) => Promise<T>
  profileName?: string
  // Retry bounds for the profile calls (OBS rejects them with code 600 for a
  // moment right after startup). Defaults match callReady (25 tries × 800ms).
  tries?: number
  delayMs?: number
}

const PROFILE = 'AxiStream'

/** Ensure OBS is on an AxiStream-owned profile with no external (YouTube) auth.
 *
 *  A profile that carries external auth (OBS's `[Auth] Type=YouTube - RTMP`)
 *  makes OBS route "Start Streaming" through its YouTube *broadcast* flow instead
 *  of a plain RTMP push. In our headless setup that flow silently aborts, so
 *  go-live returns success but never sends a single byte — confirmed 2026-06-24:
 *  with auth present `StartStream` produced zero RTMP activity; with it removed,
 *  OBS connected to the RTMP URL. A freshly created profile has no auth, so this
 *  switches us onto one.
 *
 *  Each call is wrapped in callReady because OBS rejects profile requests (code
 *  600) for a short window after startup. Best-effort and idempotent: returns the
 *  active profile name, or null if the calls keep failing (caller keeps going —
 *  go-live just inherits whatever profile is current). Never throws. */
export async function ensureCleanProfile(deps: ProfileDeps): Promise<string | null> {
  const name = deps.profileName ?? PROFILE
  const ready = <T>(fn: () => Promise<T>) => callReady(fn, { tries: deps.tries, delayMs: deps.delayMs })
  try {
    const { profiles, currentProfileName } =
      await ready(() => deps.call<{ profiles: string[]; currentProfileName: string }>('GetProfileList'))
    if (!profiles.includes(name)) await ready(() => deps.call('CreateProfile', { profileName: name }))
    if (currentProfileName !== name) await ready(() => deps.call('SetCurrentProfile', { profileName: name }))
    return name
  } catch {
    return null
  }
}

/** Make OBS rebuild its outputs by switching to a scratch profile and back.
 *
 *  OBS's Simple output mode builds its stream encoder only when outputs are
 *  reset — at startup, on the Settings dialog's Apply, or on a profile switch.
 *  `SetProfileParameter` writes the value but triggers none of those, so a
 *  changed `SimpleOutput.StreamEncoder` was silently ignored until the next
 *  OBS restart (confirmed 2026-12-06: HEVC selected, `codec: H264` streamed).
 *  A profile switch is the only reset obs-websocket can trigger.
 *
 *  OBS refuses a profile switch while any output is active, so the caller must
 *  stop the virtual cam first. The scratch profile is created on first use; it
 *  is never the profile go-live runs on. Returns true once OBS has left and is
 *  back on the named profile. Never throws, and always tries to land back on
 *  the named profile, even when the switch away failed. */
export async function reloadProfile(deps: ProfileDeps): Promise<boolean> {
  const name = deps.profileName ?? PROFILE
  const scratch = `${name} (reload)`
  const ready = <T>(fn: () => Promise<T>) => callReady(fn, { tries: deps.tries, delayMs: deps.delayMs })
  let left = false
  try {
    const { profiles } = await ready(() => deps.call<{ profiles: string[] }>('GetProfileList'))
    // CreateProfile switches to the new profile as well.
    if (profiles.includes(scratch)) await ready(() => deps.call('SetCurrentProfile', { profileName: scratch }))
    else await ready(() => deps.call('CreateProfile', { profileName: scratch }))
    left = true
  } catch { /* fall through: still make sure we end on the named profile */ }
  try {
    await ready(() => deps.call('SetCurrentProfile', { profileName: name }))
    const { currentProfileName } = await ready(() => deps.call<{ currentProfileName: string }>('GetProfileList'))
    // Back on the right profile is not enough: if OBS never left, nothing reset.
    return left && currentProfileName === name
  } catch {
    return false
  }
}
