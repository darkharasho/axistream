import { useEffect, useRef, useState } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import type { AppState, AudioDevice, AxiApi, CaptureTargetOption } from '../../shared/state.js'
import { useModalKeys } from '../use-modal-keys.js'
import { Select } from './Select.js'

const STEPS = ['Capture', 'YouTube', 'Microphone', 'Ready'] as const

export function WelcomeWizard({ state, axi, onClose, onGoLive }: { state: AppState; axi: AxiApi; onClose: () => void; onGoLive: () => void }) {
  const [step, setStep] = useState(0)
  const ref = useRef<HTMLDivElement>(null)
  useModalKeys(ref, onClose)

  const [devices, setDevices] = useState<AudioDevice[]>([])
  const [test, setTest] = useState<{ st: 'idle' | 'recording' | 'ready' | 'error'; url?: string; error?: string }>({ st: 'idle' })
  // Fetched when the mic step opens, not at mount: on a first launch the wizard
  // opens before capture is provisioned, OBS has no mic input yet, and the
  // list comes back empty — which a mount-time fetch would keep for good.
  useEffect(() => {
    if (step !== 2) return
    void axi.getAudioDevices().then(setDevices).catch(() => setDevices([]))
  }, [step])

  const capture = state.capture
  const connected = state.youtube.connected

  // Only the capture step gates. YouTube and the mic check are skippable —
  // a stream key set later in Settings is a legitimate path, and a user who
  // knows their mic works should not have to prove it.
  const canAdvance = step !== 0 || capture !== null

  // Same shape as StreamScreen.runSetup: provision restarts the sidecar and
  // polls for a non-black frame, seconds of silence in which a user will click
  // again and fire a second concurrent rebuild. The .catch is required, not
  // decorative — main publishes the human-readable ERROR state, and without it
  // an IPC rejection becomes an unhandled renderer promise.
  const [setupPending, setSetupPending] = useState(false)
  const setupInFlight = useRef(false)
  const runSetup = (target?: CaptureTargetOption) => {
    if (setupInFlight.current) return
    setupInFlight.current = true
    setSetupPending(true)
    Promise.resolve(axi.provision(target)).catch(() => {}).finally(() => {
      setupInFlight.current = false
      setSetupPending(false)
    })
  }
  // On Windows with more than one display provision returns CHOOSING_TARGET,
  // and StreamScreen's picker renders underneath this modal's backdrop. The
  // wizard has to offer the list itself or step 0 is a dead end.
  const choosing = state.phase === 'CHOOSING_CAPTURE'
  const preparing = state.phase === 'PREPARING_CAPTURE' || setupPending

  const runMicTest = async () => {
    setTest({ st: 'recording' })
    try {
      const r = await axi.recordAudioTest()
      if (r.ok && r.clip) setTest({ st: 'ready', url: URL.createObjectURL(new Blob([r.clip as BlobPart], { type: r.mime ?? 'audio/mp4' })) })
      else setTest({ st: 'error', error: r.error ?? 'Test failed' })
    } catch (err) {
      // Best-effort like every other OBS/device call — a rejection must not
      // strand the UI on "Recording — speak now…" forever.
      setTest({ st: 'error', error: err instanceof Error ? err.message : 'Test failed' })
    }
  }

  return (
    <div className="axi-scrim modal-backdrop">
      <div className="axi-modal wizard" ref={ref} role="dialog" aria-modal="true" aria-label="Set up AxiStream">
        <div className="axi-modal__head wizard-head">
          <h3>{STEPS[step]}</h3>
          <button className="welcome-x" aria-label="Close" onClick={onClose}><X size={13} /></button>
        </div>
        <div className="axi-modal__body">
          <ol className="wizard-dots">
            {STEPS.map((s, i) => <li key={s} className={i === step ? 'on' : i < step ? 'done' : ''} />)}
          </ol>

          {step === 0 ? (
            <div className="wizard-body">
              <p className="axi-ink-dim">AxiStream captures one screen or window — the one showing your game.</p>
              {capture
                ? <p className="wizard-ok"><Check size={14} /> Capturing {capture.sourceLabel}</p>
                : choosing
                ? <div className="capture-target-list" role="list" aria-label="Available displays">
                    {state.captureTargets.map((target) => (
                      <button key={`${target.property}:${String(target.value)}`} className="axi-btn target"
                        disabled={setupPending} onClick={() => runSetup(target)}>{target.label}</button>
                    ))}
                  </div>
                : <button className="axi-btn axi-btn--primary axi-btn--sm" disabled={preparing} onClick={() => runSetup()}>
                    {preparing ? <><Loader2 size={13} className="spin" /> Preparing capture…</> : 'Choose what to capture'}
                  </button>}
            </div>
          ) : null}

          {step === 1 ? (
            <div className="wizard-body">
              <p className="axi-ink-dim">Connecting YouTube lets AxiStream create the broadcast for you — no stream key to copy.</p>
              {connected
                ? <p className="wizard-ok"><Check size={14} /> Connected as {state.youtube.channel}</p>
                : <button className="axi-btn axi-btn--primary axi-btn--sm" onClick={() => void axi.connectYouTube()}>Connect YouTube</button>}
              <p className="axi-ink-dim">You can skip this and paste a stream key in Settings instead.</p>
            </div>
          ) : null}

          {step === 2 ? (
            <div className="wizard-body">
              <p className="axi-ink-dim">Hear yourself before a stranger does.</p>
              <Select
                label="Microphone"
                value={state.audio.micDevice ?? ''}
                systemLabels
                onChange={(v) => { void axi.setMicEnabled(true); void axi.setMicDevice(v) }}
                options={[
                  { value: '', label: 'Choose a microphone…' },
                  ...devices.map((d) => ({ value: d.id, label: d.name })),
                ]}
              />
              <button className="axi-btn axi-btn--ghost axi-btn--sm" disabled={test.st === 'recording'} onClick={() => void runMicTest()}>
                {test.st === 'recording' ? <><Loader2 size={13} className="spin" /> Recording — speak now…</> : 'Test my mic'}
              </button>
              {test.st === 'ready' && test.url ? <audio controls autoPlay src={test.url} /> : null}
              {test.st === 'error' ? <p className="field-err" role="alert">{test.error}</p> : null}
            </div>
          ) : null}

          {step === 3 ? (
            <div className="wizard-body">
              <p className="wizard-ok">{capture ? <Check size={14} /> : null} Capture — {capture ? capture.sourceLabel : 'not set up'}</p>
              <p className="wizard-ok">{connected ? <Check size={14} /> : null} YouTube — {connected ? state.youtube.channel : 'using a stream key'}</p>
              <p className="wizard-ok">{test.st === 'ready' ? <Check size={14} /> : null} Microphone — {test.st === 'ready' ? 'tested' : 'not tested'}</p>
              <p className="axi-ink-dim">Everything here can be changed later in Settings.</p>
            </div>
          ) : null}
        </div>

        <div className="axi-modal__foot">
          <button className="axi-btn axi-btn--ghost axi-btn--sm" onClick={onClose}>Skip setup</button>
          <span className="spacer" />
          <button className="axi-btn axi-btn--ghost axi-btn--sm" disabled={step === 0} onClick={() => setStep((s) => s - 1)}>Back</button>
          {step === STEPS.length - 1
            ? <button className="axi-btn axi-btn--primary axi-btn--sm" onClick={onGoLive}>Go live</button>
            : <button className="axi-btn axi-btn--primary axi-btn--sm" disabled={!canAdvance} onClick={() => setStep((s) => s + 1)}>Next</button>}
        </div>
      </div>
    </div>
  )
}
