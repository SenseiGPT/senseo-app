import type { FormEvent } from 'react';
import type { CampRoom } from '../../types/events';
import { Modal } from '../Modal';
import { EventField } from '../events/EventField';
import { EventFeedback } from '../events/EventFeedback';

interface CampRoomDialogProps {
  room?: CampRoom;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onReload: () => void;
  onSave: (room: CampRoom) => void;
}

export function CampRoomDialog({ room, busy, error, onClose, onReload, onSave }: CampRoomDialogProps) {
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onSave({id: room?.id ?? crypto.randomUUID(), name: String(form.get('name')).trim(), capacity: Number(form.get('capacity')),
      notes: String(form.get('notes')).trim() || null});
  };
  return <Modal title={room ? 'Редактирай стая' : 'Добави стая'} busy={busy} onClose={onClose}>
    <EventFeedback error={error} retry={onReload} />
    <form className="form-grid wide event-form" onSubmit={save}>
      <EventField label="Име / номер на стаята"><input className="input" name="name" required maxLength={100} defaultValue={room?.name} placeholder="Стая 101" /></EventField>
      <EventField label="Брой легла"><input className="input" name="capacity" type="number" required min={1} max={100} defaultValue={room?.capacity ?? 3} /></EventField>
      <EventField label="Бележки (по избор)"><textarea className="input" name="notes" maxLength={2000} defaultValue={room?.notes ?? ''} /></EventField>
      <button type="submit" className="primary-button" disabled={busy} aria-disabled={busy}>{busy ? 'Записване…' : 'Запази стаята'}</button>
    </form>
  </Modal>;
}
