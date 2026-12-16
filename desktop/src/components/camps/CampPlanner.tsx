import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { eventPlanningApi } from '../../api/eventPlanning';
import { AssignmentDialog } from '../events/AssignmentDialog';
import { CampMemberDetails } from './CampMemberDetails';
import { campsApi } from '../../api/camps';
import { cn } from '../../lib/cn';
import { formatCurrency, formatDate } from '../../lib/format';
import type { CampDetail, CampParticipant, CampRoom } from '../../types/events';
import { EventFeedback } from '../events/EventFeedback';
import { EventField } from '../events/EventField';
import { WidgetActions } from '../WidgetActions';
import { EventTransport } from '../events/EventTransport';
import { EventDocuments } from '../events/EventDocuments';
import { PAGE_SIZE, Pagination, pageItems } from '../Pagination';
import { CampParticipantDialog } from './CampParticipantDialog';
import { CampRoomDialog } from './CampRoomDialog';
import { CampPayments } from './CampPayments';
import { CampExam } from './CampExam';
import type { localAthletes } from '../../api/localAthletes';

type Section = 'participants' | 'payments' | 'rooms' | 'transport' | 'exam' | 'documents';
interface CampPlannerProps { data: CampDetail; isAdmin: boolean; onOpenAthlete: (id: string) => void; onOpenExam: (id: string) => void; local?: ReturnType<typeof localAthletes> }
const sections: {key: Section; label: string}[] = [
  {key: 'participants', label: 'Участници'}, {key: 'payments', label: 'Плащания'}, {key: 'rooms', label: 'Стаи'},
  {key: 'transport', label: 'Транспорт'}, {key: 'exam', label: 'Изпит'}, {key: 'documents', label: 'Документи'},
];

export function CampPlanner({ data, isAdmin, onOpenAthlete, onOpenExam, local }: CampPlannerProps) {
  const source = local?.camps ?? campsApi;
  const planning = local?.eventPlanning ?? eventPlanningApi;
  const {camp, participants, rooms} = data;
  const client = useQueryClient();
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [assignRoom, setAssignRoom] = useState<string | null>(null);
  const travel = useQuery({queryKey: ['event-travel', 'camps', camp.id], queryFn: () => planning.travel('camps', camp.id)});
  const [section, setSection] = useState<Section>('participants');
  const [editor, setEditor] = useState<'participant' | 'room' | null>(null);
  const [participant, setParticipant] = useState<CampParticipant>();
  const [room, setRoom] = useState<CampRoom>();
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [editorRevision, setEditorRevision] = useState(camp.revision);
  const mutation = useMutation({mutationFn: (save: () => Promise<CampDetail>) => save(), onSuccess: result => {
    client.setQueryData(['camps', camp.id], result);
    void client.invalidateQueries({queryKey: ['camps'], exact: true});
    void client.invalidateQueries({queryKey: ['event-travel', 'camps', camp.id]});
    setEditor(null);
  }});
  const busy = mutation.isPending;
  const reload = () => {mutation.reset(); setEditor(null); void client.invalidateQueries({queryKey: ['camps', camp.id]});};
  const openParticipant = (row?: CampParticipant) => {mutation.reset(); setEditorRevision(camp.revision); setParticipant(row); setEditor('participant');};
  const openRoom = (row?: CampRoom) => {mutation.reset(); setEditorRevision(camp.revision); setRoom(row); setEditor('room');};
  const visible = participants.filter(row => row.name.toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg')));
  const unassigned = participants.filter(row => !row.roomId);
  const paid = participants.filter(row => row.feePaid);
  const detailPerson = participants.find(row => row.athleteId === detailsId);
  const assignmentRoom = rooms.find(row => row.id === assignRoom);
  const outstanding = participants.filter(row => !row.feePaid).reduce((sum, row) => sum + row.feeAmount, 0);

  return <article className="panel tournament-detail-page detail-stack camp-planner">
    <header className="planning-header"><div><p className="eyebrow">План на лагера</p><h2>{camp.title}</h2>
      <p className="muted">{camp.location} · {formatDate(camp.startDate)} – {formatDate(camp.endDate)}</p></div>
      <div className="planning-fee"><span className="muted">Основна такса</span><strong>{formatCurrency(camp.campFee)}</strong></div>
    </header>
    <dl className="exam-summary planning-summary">
      <div><dt>Участници</dt><dd>{participants.length}</dd></div>
      <div><dt>Платили</dt><dd>{paid.length} / {participants.length}</dd></div>
      <div><dt>Оставащи такси</dt><dd>{formatCurrency(outstanding)}</dd></div>
      <div><dt>Без стая</dt><dd>{unassigned.length}</dd></div>
    </dl>
    <nav className="tournament-tabs planning-tabs" aria-label="Раздели на лагера">{sections.map(item =>
      <button key={item.key} type="button" className={cn('tournament-tab', section === item.key && 'is-current')}
        aria-current={section === item.key ? 'page' : undefined} onClick={() => {setSection(item.key); mutation.reset();}}>{item.label}</button>)}</nav>
    {!editor && <EventFeedback error={mutation.error} retry={reload} />}
    {busy && <p className="muted" role="status">Записване…</p>}
    {mutation.isSuccess && <p className="success-message" role="status">Промените са записани.</p>}
    {section === 'participants' && <section className="planning-section" aria-label="Участници">
      <header className="section-heading"><div><h3>Кой идва с нас</h3><p className="muted">Отвори участник за настаняване, транспорт, плащания и документи.</p></div>
        {isAdmin && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => openParticipant()}>Добави участник +</button>}
      </header>
      <EventFeedback pending={travel.isLoading} error={travel.error} retry={() => void travel.refetch()} />
      <EventField label="Търси участник"><input className="input" type="search" value={search} onChange={event => {setSearch(event.target.value); setPage(1);}} /></EventField>
      {!visible.length && <p className="empty-card">{participants.length ? 'Няма съвпадения. Изчисти търсенето.' : 'Все още няма участници. Добави първия член.'}</p>}
      <ul className="planning-rows">{pageItems(visible, page).map(row => {
        const car = travel.data?.vehicles[travel.data.assignments[row.athleteId]] ?? Object.values(travel.data?.vehicles ?? {}).find(vehicle => vehicle.driverAthleteId === row.athleteId);
        return <li key={row.athleteId}><button type="button" className="camper-entry" aria-haspopup="dialog" onClick={() => setDetailsId(row.athleteId)}>
          <strong>{row.name}</strong><span>{row.feePaid ? 'Платено' : 'Неплатено · ' + formatCurrency(row.feeAmount)}</span>
          <span>{rooms.find(room => room.id === row.roomId)?.name ?? 'Без стая'}</span><span>{car?.label ?? (travel.isLoading ? 'Зареждане…' : travel.error ? 'Транспортът не е зареден' : 'Без транспорт')} →</span>
        </button></li>;
      })}</ul>
      <Pagination total={visible.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="Участници" />
    </section>}
    {section === 'payments' && <CampPayments participants={participants} isAdmin={isAdmin} busy={busy}
      onToggle={(row, feePaid) => mutation.mutate(() => source.participant(camp.id, camp.revision, {...row, feePaid}))}
      onOpen={setDetailsId} onEdit={openParticipant} onAdd={() => openParticipant()} />}
    {section === 'rooms' && <section className="planning-section" aria-label="Разпределение по стаи">
      <header className="section-heading"><div><h3>Кой с кого е в стая</h3><p className="muted">Отвори „Настани участници“ на съответната стая.</p></div>
        {isAdmin && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => openRoom()}>Добави стая +</button>}
      </header>
      <p className="planning-note">Без стая: {unassigned.length} участници.</p>
      {!rooms.length && <p className="empty-card">Все още няма стаи. Добави име на стая и броя легла.</p>}
      <ul className="planning-board">{rooms.map(row => {
        const occupants = participants.filter(person => person.roomId === row.id);
        return <li key={row.id} className="planning-card widget-action-host">
          {isAdmin && <WidgetActions label={row.name} busy={busy} onEdit={() => openRoom(row)}
            removeDisabled={occupants.length > 0} removeHint="Премести участниците, за да премахнеш стаята."
            onRemove={() => mutation.mutateAsync(() => source.removeRoom(camp.id, camp.revision, row.id))} />}<div className="planning-card-heading"><h4>{row.name}</h4>
          <span className="soft-badge">{occupants.length} / {row.capacity} легла</span></div>
          {occupants.length ? <ul className="planning-names">{occupants.map(person => <li key={person.athleteId}>{isAdmin
            ? <button type="button" className="text-button-inline" aria-haspopup="dialog" onClick={() => setDetailsId(person.athleteId)}>{person.name}</button> : person.name}</li>)}</ul>
            : <p className="muted">Все още няма настанени участници.</p>}
          {row.notes && <p className="planning-note">{row.notes}</p>}
          {isAdmin && <div className="planning-actions"><button type="button" className="secondary-button" aria-haspopup="dialog" disabled={busy} aria-disabled={busy} onClick={() => {mutation.reset(); setAssignRoom(row.id);}}>Настани участници</button>
          </div>}
        </li>;
      })}</ul>
    </section>}
    {section === 'transport' && <EventTransport scope="camps" eventId={camp.id} isAdmin={isAdmin} planning={planning} membersApi={local} />}
    {section === 'documents' && <EventDocuments scope="camps" eventId={camp.id} isAdmin={isAdmin} planning={planning} membersApi={local} filesApi={local?.documents} />}
    {section === 'exam' && <CampExam camp={camp} isAdmin={isAdmin} onOpenExam={onOpenExam} local={local} />}
    {assignmentRoom && <AssignmentDialog title={'Настаняване · ' + assignmentRoom.name} capacity={assignmentRoom.capacity} busy={busy} error={mutation.error}
      onClose={() => setAssignRoom(null)} people={participants.filter(row => !row.roomId || row.roomId === assignmentRoom.id)
        .map(row => ({id: row.athleteId, name: row.name, assigned: row.roomId === assignmentRoom.id}))}
      onAssign={(id, assigned) => {const row = participants.find(person => person.athleteId === id); if (row) mutation.mutate(() => source.participant(camp.id, camp.revision, {...row, roomId: assigned ? assignmentRoom.id : null}));}} />}
    {detailPerson && <CampMemberDetails local={local} data={data} person={detailPerson} travel={travel.data} travelLoading={travel.isLoading} travelError={travel.error}
      isAdmin={isAdmin} busy={busy} onClose={() => setDetailsId(null)} onOpenAthlete={onOpenAthlete}
      onEdit={() => {setDetailsId(null); openParticipant(detailPerson);}}
      onRemove={() => mutation.mutateAsync(() => source.removeParticipant(camp.id, camp.revision, detailPerson.athleteId), {onSuccess: () => setDetailsId(null)})} />}
    {editor === 'participant' && <CampParticipantDialog membersApi={local} data={data} participant={participant} busy={busy} error={mutation.error}
      onClose={() => setEditor(null)} onReload={reload} onSave={row => mutation.mutate(() => source.participant(camp.id, editorRevision, row))} />}
    {editor === 'room' && <CampRoomDialog room={room} busy={busy} error={mutation.error} onClose={() => setEditor(null)} onReload={reload}
      onSave={row => mutation.mutate(() => source.room(camp.id, editorRevision, row))} />}
  </article>;
}
