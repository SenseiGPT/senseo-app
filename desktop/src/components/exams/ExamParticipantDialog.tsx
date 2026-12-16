import { Select } from '../Select';
import { useState, type FormEvent } from 'react';
import { useQuery } from '@tanstack/react-query';
import { athletesApi } from '../../api/services';
import { beltRankDisplayName, formatCurrency } from '../../lib/format';
import type { BeltRank } from '../../types/api';
import type { ExamDetail, ExamParticipant } from '../../types/events';
import { BeltBadge } from '../BeltBadge';
import { ExamPriceFields } from './ExamPriceFields';
import { Modal } from '../Modal';
import { EventFeedback } from '../events/EventFeedback';
import { EventField } from '../events/EventField';

interface ExamParticipantDialogProps {
  exam: ExamDetail;
  participant?: ExamParticipant;
  busy: boolean;
  error: unknown;
  onClose: () => void;
  onReload: () => void;
  onSave: (id: string, rank: BeltRank) => void;
  onSavePrice: (rank: BeltRank, examFee: number, beltPrice: number) => void;
  membersApi?: Pick<typeof athletesApi, 'getAll'>;
}

const ranks = Object.keys(beltRankDisplayName) as BeltRank[];

export function ExamParticipantDialog({
  exam, participant, busy, error, onClose, onReload, onSave, onSavePrice, membersApi = athletesApi,
}: ExamParticipantDialogProps) {
  const [athleteId, setAthleteId] = useState(participant?.athleteId ?? '');
  const [targetRank, setTargetRank] = useState<BeltRank | ''>(participant?.targetRank ?? '');
  const athletes = useQuery({queryKey: ['athletes'], queryFn: membersApi.getAll});
  const roster = new Set(exam.participants.map(row => row.athleteId));
  const members = athletes.data?.filter(athlete => athlete.isActive && athlete.clubId === exam.exam.clubId
    && (athlete.id === participant?.athleteId || !roster.has(athlete.id))) ?? [];
  const selected = members.find(athlete => athlete.id === athleteId);
  const currentRank = selected?.beltRank;
  const currentIndex = currentRank ? ranks.indexOf(currentRank) : -1;
  const options = currentIndex >= 0 ? ranks.slice(currentIndex + 1) : [];
  const chosenRank = targetRank && options.includes(targetRank) ? targetRank : undefined;
  const price = chosenRank ? exam.prices[chosenRank] : undefined;
  const canSubmit = Boolean(athleteId && chosenRank) && !busy;
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSubmit || !chosenRank) return;
    if (price) {
      onSave(athleteId, chosenRank);
    } else {
      const values = new FormData(event.currentTarget);
      onSavePrice(chosenRank, Number(values.get('examFee')), Number(values.get('beltPrice')));
    }
  };

  return <Modal title={participant ? 'Редактирай участник' : 'Добави участник'} busy={busy} onClose={onClose}>
    <EventFeedback pending={athletes.isLoading} error={athletes.error} retry={() => void athletes.refetch()} />
    <form className="form-grid wide event-form" onSubmit={save}>
      {participant ? <p>{participant.name}</p> : <>
        <EventField label="Член">
          <Select className="input" value={athleteId} required onChange={event => {
            setAthleteId(event.target.value);
            setTargetRank('');
          }}>
            <option value="">Избери член</option>
            {members.map(athlete => <option key={athlete.id} value={athlete.id}>
              {[athlete.firstName, athlete.middleName, athlete.lastName].filter(Boolean).join(' ')}
            </option>)}
          </Select>
        </EventField>
      </>}
      {selected && currentRank && currentIndex >= 0 && <div className="field">
        <span className="field-label">Текуща степен</span>
        <BeltBadge rank={currentRank} compact />
      </div>}
      <EventField label="Степен за защита">
        <Select className="input" value={targetRank} required disabled={options.length === 0}
          aria-disabled={options.length === 0} onChange={event => setTargetRank(event.target.value as BeltRank | '')}>
          <option value="">Избери степен</option>
          {options.map(rank => <option key={rank} value={rank}>{beltRankDisplayName[rank]}{exam.prices[rank] ? '' : ' · без цени'}</option>)}
        </Select>
      </EventField>
      {selected && currentIndex < 0 && <p className="muted">Първо задай текуща степен в профила на члена.</p>}
      {selected && currentIndex >= 0 && options.length === 0
        && <p className="muted">Това е най-високата степен в приложението.</p>}
      {chosenRank && !price && <ExamPriceFields rank={chosenRank} />}
      {price && <p className="muted">Изпит {formatCurrency(price.examFee)} · Колан {formatCurrency(price.beltPrice)}</p>}
      {!participant && !athletes.isLoading && !athletes.error && members.length === 0
        && <p className="muted">Няма налични членове, които отговарят на търсенето.</p>}
      <button type="submit" className="primary-button" disabled={!canSubmit} aria-disabled={!canSubmit}>
        {chosenRank && !price ? 'Запази цените' : 'Запази участника'}
      </button>
      <EventFeedback error={error} retry={onReload} />
    </form>
  </Modal>;
}
