import { useEffect, useRef, useState } from 'react'

// A dialog with Cancel / Save. onSubmit may throw; the message is shown in the dialog.
export default function Modal({ title, onClose, onSubmit, submitLabel = 'Save', children }) {
  const ref = useRef(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    const d = ref.current
    try { d.showModal() } catch { d.setAttribute('open', '') }
    return () => { try { d.close() } catch { /* already closed */ } }
  }, [])

  async function submit(e) {
    e.preventDefault()
    setBusy(true); setErr('')
    try { await onSubmit(); onClose() } catch (x) { setErr(x.message || 'Could not save'); setBusy(false) }
  }

  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }}>
      <form onSubmit={submit}>
        <h3>{title}</h3>
        {children}
        {err && <div className="warn">{err}</div>}
        <div className="dlg-acts">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn pri" disabled={busy}>{busy ? 'Saving…' : submitLabel}</button>
        </div>
      </form>
    </dialog>
  )
}
