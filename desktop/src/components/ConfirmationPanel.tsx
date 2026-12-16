import { createContext, useLayoutEffect, useRef, useState } from 'react';
import { EventFeedback } from './events/EventFeedback';

export interface ConfirmationRequest {
  title: string;
  description: string;
  actionLabel: string;
  onConfirm: () => void | Promise<unknown>;
  returnFocus?: () => void;
}
export const ModalConfirmationContext = createContext<((request: ConfirmationRequest) => void) | null>(null);

export function ConfirmationPanel({request, onClose, onBusyChange}: {
  request: ConfirmationRequest; onClose: () => void; onBusyChange: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>();
  const cancel = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {cancel.current?.focus();}, []);
  const confirm = async () => {
    setBusy(true); onBusyChange(true); setError(undefined);
    try {await request.onConfirm(); onClose();}
    catch (failure) {setError(failure);}
    finally {setBusy(false); onBusyChange(false);}
  };
  return <section className="confirmation-panel">
    <p>{request.description}</p>
    <EventFeedback error={error} />
    <div className="confirmation-actions">
      <button ref={cancel} type="button" className="secondary-button" disabled={busy} aria-disabled={busy} onClick={onClose}>Отмени</button>
      <button type="button" className="secondary-button danger-button" disabled={busy} aria-disabled={busy}
        onClick={() => void confirm()}>{busy ? 'Премахване…' : request.actionLabel}</button>
    </div>
  </section>;
}
