import { X } from 'lucide-react'

// On Linux, OBS is hidden by running it inside `cage`, a headless compositor.
// Without cage the launcher falls back to a normal visible OBS window — the
// app still works, but an unexplained OBS window looks like a bug, so say why.
// Dismissal is for this session only: it comes back next launch until fixed.
export function CageNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div className="cage-notice axi-notice" role="status">
      <span>
        OBS is showing as a window because <code>cage</code> isn't installed.
        Install cage and restart AxiStream to hide it.
      </span>
      <button className="welcome-x" aria-label="Dismiss" onClick={onDismiss}><X size={13} /></button>
    </div>
  )
}
