import { useMutation, useQuery } from '@tanstack/react-query';
import { eventPlanningApi } from '../../api/eventPlanning';
import { documentsApi } from '../../api/services';
import { formatCurrency } from '../../lib/format';
import type { CampDetail, CampParticipant, TravelPlan } from '../../types/events';
import { Modal } from '../Modal';
import { EventFeedback } from '../events/EventFeedback';
import { WidgetActions } from '../WidgetActions';
import type { localAthletes } from '../../api/localAthletes';

interface CampMemberDetailsProps {
  data: CampDetail; person: CampParticipant; travel?: TravelPlan; travelLoading: boolean; travelError: unknown;
  isAdmin: boolean; busy: boolean; onClose: () => void; onOpenAthlete: (id: string) => void;
  onEdit: () => void; onRemove: () => void | Promise<unknown>;
  local?: ReturnType<typeof localAthletes>;
}

export function CampMemberDetails({data, person, travel, travelLoading, travelError, isAdmin, busy, onClose, onOpenAthlete, onEdit, onRemove, local}: CampMemberDetailsProps) {
  const planning = local?.eventPlanning ?? eventPlanningApi;
  const documents = useQuery({queryKey: ['documents', 'camps', data.camp.id], queryFn: () => planning.documents('camps', data.camp.id), enabled: isAdmin});
  const download = useMutation({mutationFn: (local?.documents ?? documentsApi).download});
  const car = travel?.vehicles[travel.assignments[person.athleteId]] ?? Object.values(travel?.vehicles ?? {}).find(vehicle => vehicle.driverAthleteId === person.athleteId);
  const files = documents.data?.filter(file => !file.athleteId || file.athleteId === person.athleteId) ?? [];
  return <Modal title="Участник в лагера" busy={busy} onClose={onClose}>
    <div className="planning-section">
      {isAdmin && <WidgetActions label={person.name} busy={busy} onEdit={onEdit} onRemove={onRemove}
        removeDisabled={person.feePaid} removeHint="Първо изчисти плащането от раздел „Плащания“." />}
      <button type="button" className="text-button-inline camp-profile-link" onClick={() => onOpenAthlete(person.athleteId)}>{person.name}</button>
      <dl className="camp-details">
        <div><dt>Стая</dt><dd>{data.rooms.find(room => room.id === person.roomId)?.name ?? 'Без стая'}</dd></div>
        <div><dt>Кола</dt><dd>{car ? car.label + ' · ' + car.driverName : travelLoading ? 'Зареждане…' : travelError ? 'Не е заредена' : 'Без транспорт'}</dd></div>
        <div><dt>Плащане</dt><dd>{person.feePaid ? 'Платено' : 'Неплатено'}</dd></div>
        <div><dt>Остава за плащане</dt><dd>{formatCurrency(person.feePaid ? 0 : person.feeAmount)}</dd></div>
      </dl>
      <EventFeedback error={travelError} />
      {person.notes && <p className="planning-note">{person.notes}</p>}
      <h3>Документи за лагера</h3>
      {!isAdmin ? <p className="muted">Документите са достъпни за администраторите.</p> : <>
        <EventFeedback pending={documents.isLoading} error={documents.error || download.error} retry={() => void documents.refetch()} />
        {documents.isSuccess && !files.length && <p className="empty-card">Все още няма общи документи или файлове за този участник. Качи ги от раздел „Документи“.</p>}
        <ul className="planning-rows">{files.map(file => <li key={file.id}><div><strong>{file.title || file.fileName}</strong><p className="muted">{file.athleteId ? 'За участника' : 'Общ документ'}</p></div>
          <button type="button" className="secondary-button" disabled={download.isPending} aria-disabled={download.isPending} onClick={() => download.mutate(file)}>Изтегли</button></li>)}</ul>
      </>}

    </div>
  </Modal>;
}
