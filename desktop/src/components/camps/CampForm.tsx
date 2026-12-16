import { useState, type FormEvent } from 'react';
import type { CampRequest } from '../../types/events';
import { EventField } from '../events/EventField';

interface CampFormProps {
  busy: boolean;
  onSave: (request: CampRequest) => void;
}

export function CampForm({ busy, onSave }: CampFormProps) {
  const [startDate, setStartDate] = useState('');
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSave({
      title: String(values.get('title')).trim(),
      startDate,
      endDate: String(values.get('endDate')),
      location: String(values.get('location')).trim(),
      campFee: Number(values.get('campFee')),
    });
  };

  return <form className="form-grid wide event-form" onSubmit={save}>
    <EventField label="Име"><input className="input" name="title" required maxLength={255} /></EventField>
    <EventField label="Място"><input className="input" name="location" required maxLength={255} /></EventField>
    <EventField label="Начална дата"><input className="input" name="startDate" type="date" value={startDate} required
      onChange={event => setStartDate(event.target.value)} /></EventField>
    <EventField label="Крайна дата"><input className="input" name="endDate" type="date" required min={startDate || undefined} /></EventField>
    <EventField label="Такса за лагер (EUR)"><input className="input" name="campFee" type="number" required min="0" max="9999999999.99" step="0.01" defaultValue="0" /></EventField>
    <button className="primary-button" type="submit" disabled={busy} aria-disabled={busy}>{busy ? 'Създаване…' : 'Създай лагер'}</button>
  </form>;
}
