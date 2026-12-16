import { ReactNode, useId, useLayoutEffect, useRef, useState } from 'react';
import { ConfirmationPanel, ModalConfirmationContext, type ConfirmationRequest } from './ConfirmationPanel';
import { createPortal } from 'react-dom';

interface ModalProps {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}

export function Modal({ title, children, onClose, busy = false }: ModalProps) {
  const [confirmation, setConfirmation] = useState<ConfirmationRequest | null>(null);
  const [confirmationBusy, setConfirmationBusy] = useState(false);
  const previousConfirmation = useRef<ConfirmationRequest | null>(null);
  const locked = busy || confirmationBusy;
  const dismiss = () => {if (confirmation) setConfirmation(null); else onClose();};
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useLayoutEffect(() => {
    if (!confirmation) previousConfirmation.current?.returnFocus?.();
    previousConfirmation.current = confirmation;
  }, [confirmation]);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    const firstField = dialog.querySelector<HTMLElement>('.modal-body input:not([type="hidden"]):not(:disabled), .modal-body select:not(:disabled), .modal-body textarea:not(:disabled)');
    firstField?.focus();
    return () => {
      dialog.close();
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  return createPortal(
    <dialog ref={ref} className="app-modal" aria-labelledby={titleId} aria-modal="true"
      onCancel={event => { event.preventDefault(); if (!locked) dismiss(); }}
      onClick={event => {
        if (event.target !== event.currentTarget || locked) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss();
      }}>
      <header className="modal-header"><div><p className="eyebrow">Пространство Dojo</p><h2 id={titleId}>{confirmation?.title ?? title}</h2></div>
        <button type="button" className="secondary-button modal-dismiss" aria-label={`Затвори ${confirmation?.title ?? title}`} disabled={locked} onClick={dismiss}>Отмени</button>
      </header>
      <div className="modal-body" aria-busy={locked}><ModalConfirmationContext.Provider value={setConfirmation}>
        <div hidden={!!confirmation}>{children}</div>
        {confirmation && <ConfirmationPanel request={confirmation} onClose={() => setConfirmation(null)} onBusyChange={setConfirmationBusy} />}
      </ModalConfirmationContext.Provider></div>
      {locked && <p className="modal-pending" role="status">Запазване. Моля, изчакайте…</p>}
    </dialog>, document.body,
  );
}
