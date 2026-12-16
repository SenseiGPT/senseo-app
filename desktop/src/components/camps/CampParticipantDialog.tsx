import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { athletesApi } from '../../api/services';
import type { CampDetail, CampParticipant } from '../../types/events';
import { Modal } from '../Modal';
import { EventField } from '../events/EventField';
import { EventFeedback } from '../events/EventFeedback';
import { SearchSelect } from '../events/SearchSelect';
import { Tooltip } from '../Tooltip';

interface CampParticipantDialogProps {
  data: CampDetail;
  participant?: CampParticipant;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onReload: () => void;
  onSave: (row: Omit<CampParticipant, 'name'>) => void;
  membersApi?: Pick<typeof athletesApi, 'getAll'>;
}

export function CampParticipantDialog({ data, participant, busy, error, onClose, onReload, onSave, membersApi = athletesApi }: CampParticipantDialogProps) {
  const [athleteId, setAthleteId] = useState(participant?.athleteId ?? '');
  const athletes = useQuery({queryKey: ['athletes'], queryFn: membersApi.getAll, enabled: !participant});
  const enrolled = new Set(data.participants.map(row => row.athleteId));
  const members = athletes.data?.filter(person => person.isActive && person.clubId === data.camp.clubId && !enrolled.has(person.id)) ?? [];
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!athleteId) return;
    const form = new FormData(event.currentTarget);
    onSave({athleteId, roomId: participant?.roomId ?? null,
      feeAmount: participant?.feePaid ? participant.feeAmount : Number(form.get('feeAmount')),
      feePaid: participant?.feePaid ?? false, notes: String(form.get('notes')).trim() || null});
  };
  return <Modal title={participant ? 'Редактирай участник' : 'Добави участник в лагера'} busy={busy} onClose={onClose}>
    <EventFeedback pending={athletes.isLoading} error={athletes.error} retry={() => void athletes.refetch()} />
    <EventFeedback error={error} retry={onReload} />
    <form className="form-grid wide event-form" onSubmit={save}>
      {participant ? <strong>{participant.name}</strong> : <SearchSelect label="Член на клуба" required value={athleteId} onChange={setAthleteId}
        options={members.map(person => ({value: person.id, label: [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ')}))} />}
      {!participant && athletes.isSuccess && !members.length && <p className="muted">Всички активни членове вече са добавени в лагера.</p>}
      <Tooltip focusable={participant?.feePaid} label="Такса за участника" content={participant?.feePaid ? 'За промяна на таксата първо премахни отметката за плащане и запази.' : undefined}>
        <EventField label="Такса за участника (EUR)"><input className="input" name="feeAmount" type="number" required min={0} max="9999999999.99" step="0.01"
          defaultValue={participant?.feeAmount ?? data.camp.campFee} disabled={participant?.feePaid} /></EventField>
      </Tooltip>
      <EventField label="Бележки (по избор)"><textarea className="input" name="notes" maxLength={2000} defaultValue={participant?.notes ?? ''} /></EventField>
      <button type="submit" className="primary-button" disabled={busy || !athleteId} aria-disabled={busy || !athleteId}>{busy ? 'Записване…' : 'Запази участника'}</button>
    </form>
  </Modal>;
}
