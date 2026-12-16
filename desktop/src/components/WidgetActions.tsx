import { useContext, useId, useLayoutEffect, useRef, useState } from 'react';
import { Modal } from './Modal';
import { ConfirmationPanel, ModalConfirmationContext, type ConfirmationRequest } from './ConfirmationPanel';
import { Tooltip } from './Tooltip';

interface WidgetActionsProps {
  label: string;
  onEdit?: () => void;
  onRemove?: () => void | Promise<unknown>;
  busy?: boolean;
  editDisabled?: boolean;
  removeDisabled?: boolean;
  removeHint?: string;
  editHint?: string;
  editLabel?: string;
  removeLabel?: string;
  description?: string;
}

export function WidgetActions({label, onEdit, onRemove, busy = false, editDisabled, removeDisabled,
  removeHint, editHint, editLabel = 'Редактирай', removeLabel = 'Премахни', description}: WidgetActionsProps) {
  const [open, setOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<ConfirmationRequest | null>(null);
  const [removing, setRemoving] = useState(false);
  const requestInModal = useContext(ModalConfirmationContext);
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = (restore = false) => {setOpen(false); if (restore) trigger.current?.focus();};
  useLayoutEffect(() => {
    const popup = menu.current;
    if (!popup || !open) return;
    const position = () => {
      const bounds = trigger.current?.getBoundingClientRect(); if (!bounds) return;
      const width = Math.min(256, window.innerWidth - 24);
      popup.style.width = width + 'px';
      popup.style.left = Math.max(12, Math.min(bounds.right - width, window.innerWidth - width - 12)) + 'px';
      const top = window.innerHeight - bounds.bottom > popup.offsetHeight + 12
        ? bounds.bottom + 6 : bounds.top - popup.offsetHeight - 6;
      popup.style.top = Math.max(12, Math.min(top, window.innerHeight - popup.offsetHeight - 12)) + 'px';
    };
    popup.showPopover(); position(); popup.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const outside = (event: PointerEvent) => {if (!root.current?.contains(event.target as Node)) close();};
    document.addEventListener('pointerdown', outside, true); window.addEventListener('resize', position); window.addEventListener('scroll', position, true);
    return () => {popup.hidePopover(); document.removeEventListener('pointerdown', outside, true); window.removeEventListener('resize', position); window.removeEventListener('scroll', position, true);};
  }, [open]);
  const remove = () => {
    if (!onRemove || removeDisabled) return;
    close();
    const request = {title: removeLabel + ' · ' + label,
      description: description ?? `Да се премахне ли „${label}“? Потвърди, за да продължиш.`,
      actionLabel: 'Потвърди премахването', onConfirm: onRemove};
    const confirmationRequest = {...request, returnFocus: () => trigger.current?.focus()};
    if (requestInModal) requestInModal(confirmationRequest); else setConfirmation(confirmationRequest);
  };
  return <div ref={root} className="widget-actions">
    <button ref={trigger} type="button" className="widget-menu-trigger" aria-label={'Действия за ' + label}
      aria-haspopup="menu" aria-expanded={open} aria-controls={id} disabled={busy} aria-disabled={busy}
      onClick={() => open ? close(true) : setOpen(true)} onKeyDown={event => {
        if (event.key === 'Escape' && open) {event.preventDefault(); event.stopPropagation(); close(true);}
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {event.preventDefault(); setOpen(true);}
      }}><svg aria-hidden="true" viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="19" cy="12" r="1.7"/></svg></button>
    <div ref={menu} id={id} role="menu" popover="manual" className="widget-menu" aria-label={'Действия за ' + label}
      onBlur={event => {if (!root.current?.contains(event.relatedTarget)) close();}}
      onKeyDown={event => {
        if (event.key === 'Escape') {event.preventDefault(); event.stopPropagation(); close(true);}
        if (event.key === 'Tab') close();
        if (['ArrowDown','ArrowUp','Home','End'].includes(event.key)) {
          event.preventDefault();
          const items = Array.from(menu.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []);
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
            : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}>
      {onEdit && <Tooltip active={open} content={editDisabled ? editHint ?? removeHint : undefined}>
        <button type="button" role="menuitem" aria-disabled={editDisabled} onClick={() => {if (!editDisabled) {close(); onEdit();}}}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m15 4 5 5M4 20l5-1L20 8a3.5 3.5 0 0 0-5-5L4 14z"/></svg>{editLabel}</button>
      </Tooltip>}
      {onRemove && <Tooltip active={open} content={removeDisabled ? removeHint : undefined}>
        <button type="button" role="menuitem" className="widget-menu-remove" aria-disabled={removeDisabled} onClick={remove}>
          <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>{removeLabel}</button>
      </Tooltip>}
    </div>
    {confirmation && <Modal title={confirmation.title} busy={removing} onClose={() => setConfirmation(null)}>
      <ConfirmationPanel request={confirmation} onClose={() => {setConfirmation(null); requestAnimationFrame(() => trigger.current?.focus());}} onBusyChange={setRemoving} />
    </Modal>}
  </div>;
}
