import { useState } from 'react';
import { Modal } from '../Modal';
import { EventField } from './EventField';
import { EventFeedback } from './EventFeedback';
import { Tooltip } from '../Tooltip';

interface AssignmentDialogProps {
  title: string;
  people: {id: string; name: string; assigned: boolean}[];
  capacity: number;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onAssign: (id: string, assigned: boolean) => void;
}

export function AssignmentDialog({title, people, capacity, busy, error, onClose, onAssign}: AssignmentDialogProps) {
  const [search, setSearch] = useState('');
  const occupied = people.filter(person => person.assigned).length;
  const visible = people.filter(person => person.name.toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg')));
  return <Modal title={title} busy={busy} onClose={onClose}>
    <p className="planning-note">Заети места: {occupied} / {capacity}. Показани са разпределените тук и свободните участници.</p>
    <EventFeedback error={error} />
    <EventField label="Търси участник"><input className="input" type="search" value={search} onChange={event => setSearch(event.target.value)} /></EventField>
    {!visible.length && <p className="empty-card">Няма свободни участници за това търсене.</p>}
    <ul className="planning-rows">{visible.map(person => <li key={person.id}>
      <strong>{person.name}</strong><Tooltip focusable={!person.assigned && occupied >= capacity}
        label={'Добави ' + person.name} content={!person.assigned && occupied >= capacity ? 'Всички места са заети. Освободи място, за да добавиш друг участник.' : undefined}>
        <button type="button" className="secondary-button"
        disabled={busy || (!person.assigned && occupied >= capacity)} aria-disabled={busy || (!person.assigned && occupied >= capacity)}
        onClick={() => onAssign(person.id, !person.assigned)}>{person.assigned ? 'Освободи' : 'Добави'}</button>
      </Tooltip>
    </li>)}</ul>
    {busy && <p role="status">Записване…</p>}
    <button type="button" className="secondary-button" disabled={busy} aria-disabled={busy} onClick={onClose}>Готово</button>
  </Modal>;
}
