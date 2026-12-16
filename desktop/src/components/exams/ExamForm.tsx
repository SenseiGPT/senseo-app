import type { FormEvent } from 'react';
import type { BeltExam } from '../../types/events';
import { EventField } from '../events/EventField';

type ExamRequest = Pick<BeltExam, 'title' | 'examDate' | 'location'>;

interface ExamFormProps {
  busy: boolean;
  onSave: (request: ExamRequest) => void;
}

export function ExamForm({ busy, onSave }: ExamFormProps) {
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    onSave({
      title: String(values.get('title')).trim(),
      examDate: String(values.get('examDate')),
      location: String(values.get('location')).trim(),
    });
  };

  return <form className="form-grid wide event-form" onSubmit={save}>
    <EventField label="Име"><input className="input" name="title" required maxLength={255} /></EventField>
    <EventField label="Дата на изпита"><input className="input" name="examDate" type="date" required /></EventField>
    <EventField label="Място"><input className="input" name="location" required maxLength={255} /></EventField>
    <button className="primary-button" type="submit" disabled={busy} aria-disabled={busy}>Създай изпит</button>
  </form>;
}
