import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { athletesApi } from '../../api/services';
import { AssignmentDialog } from './AssignmentDialog';
import { eventPlanningApi } from '../../api/eventPlanning';
import type { EventScope, TravelPlan, TravelVehicle } from '../../types/events';
import { Modal } from '../Modal';
import { EventField } from './EventField';
import { EventFeedback } from './EventFeedback';
import { WidgetActions } from '../WidgetActions';
import { SearchSelect } from './SearchSelect';

interface EventTransportProps { scope: EventScope; eventId: string; isAdmin: boolean; planning?: typeof eventPlanningApi; membersApi?: Pick<typeof athletesApi, 'getAll'> }
interface VehicleEditor { id: string; vehicle?: TravelVehicle; revision: number }

export function EventTransport({ scope, eventId, isAdmin, planning = eventPlanningApi, membersApi = athletesApi }: EventTransportProps) {
  const client = useQueryClient();
  const [editor, setEditor] = useState<VehicleEditor | null>(null);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [driverId, setDriverId] = useState('');
  const [driverName, setDriverName] = useState('');
  const [driverPhone, setDriverPhone] = useState('');
  const members = useQuery({queryKey: ['athletes'], queryFn: membersApi.getAll, enabled: isAdmin});
  const key = ['event-travel', scope, eventId];
  const query = useQuery({queryKey: key, queryFn: () => planning.travel(scope, eventId)});
  const mutation = useMutation({
    mutationFn: (save: () => Promise<TravelPlan>) => save(),
    onSuccess: result => {
      client.setQueryData(key, result);
      void client.invalidateQueries({queryKey: [scope, eventId]});
      setEditor(null);
    },
  });
  const data = query.data;
  const busy = mutation.isPending;
  const open = (id: string = crypto.randomUUID(), vehicle?: TravelVehicle) => {
    if (!data) return;
    mutation.reset(); setDriverId(vehicle?.driverAthleteId ?? ''); setDriverName(vehicle?.driverName ?? ''); setDriverPhone(vehicle?.driverPhone ?? ''); setEditor({id, vehicle, revision: data.revision});
  };
  const reload = () => { mutation.reset(); setEditor(null); void query.refetch(); };
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!data || !editor) return;
    const form = new FormData(event.currentTarget);
    const vehicle: TravelVehicle = {
      driverAthleteId: driverId || null,
      label: String(form.get('label')).trim(), driverName: String(form.get('driverName')).trim(),
      driverPhone: String(form.get('driverPhone')).trim() || null, passengerSeats: Number(form.get('passengerSeats')),
      departure: String(form.get('departure')).trim() || null, notes: String(form.get('notes')).trim() || null,
    };
    mutation.mutate(() => planning.vehicle(scope, eventId, editor.id, editor.revision, vehicle));
  };
  const vehicles = Object.entries(data?.vehicles ?? {}).sort((a, b) => a[1].label.localeCompare(b[1].label, 'bg'));
  const unassigned = data?.people.filter(person => !data.assignments[person.athleteId] && !Object.values(data.vehicles).some(car => car.driverAthleteId === person.athleteId)).length ?? 0;

  return <section className="planning-section" aria-label="Транспорт">
    <header className="section-heading">
      <div><h3>Пътуваме заедно</h3><p className="muted">Шофьори, свободни места и разпределение по коли.</p></div>
      {isAdmin && <button type="button" className="primary-button" disabled={!data} aria-disabled={!data} onClick={() => open()} aria-haspopup="dialog">Добави кола +</button>}
    </header>
    <EventFeedback pending={query.isLoading} error={query.error} retry={() => void query.refetch()} />
    {!editor && <EventFeedback error={mutation.error} retry={reload} />}
    {busy && <p className="muted" role="status">Записване…</p>}
    {mutation.isSuccess && <p className="success-message" role="status">Транспортът е обновен.</p>}
    {data && <>
      <p className="planning-note"><strong>{unassigned}</strong> от {data.people.length} участници чакат разпределение.
        Местата са само за пътници, без шофьора.</p>
      {vehicles.length === 0 && <p className="empty-card">Все още няма уговорени коли. {isAdmin && 'Добави шофьор и броя свободни места.'}</p>}
      <ul className="planning-board">{vehicles.map(([id, vehicle]) => {
        const passengers = data.people.filter(person => data.assignments[person.athleteId] === id);
        return <li className="planning-card widget-action-host" key={id}>
          {isAdmin && <WidgetActions label={vehicle.label} busy={busy} onEdit={() => open(id, vehicle)}
            removeDisabled={passengers.length > 0} removeHint="Освободи пътниците, за да премахнеш колата."
            onRemove={() => mutation.mutateAsync(() => planning.removeVehicle(scope, eventId, id, data.revision))} />}
          <div className="planning-card-heading"><h4>{vehicle.label}</h4><span className="soft-badge">{passengers.length} / {vehicle.passengerSeats} места</span></div>
          <p><strong>{vehicle.driverName}</strong>{vehicle.driverPhone && <><br /><a href={'tel:' + vehicle.driverPhone}>{vehicle.driverPhone}</a></>}</p>
          {vehicle.departure && <p className="muted">Тръгване: {vehicle.departure}</p>}
          {passengers.length ? <ul className="planning-names">{passengers.map(person => <li key={person.athleteId}>{person.name}</li>)}</ul>
            : <p className="muted">Все още няма разпределени пътници.</p>}
          {vehicle.notes && <p className="planning-note">{vehicle.notes}</p>}
          {isAdmin && <div className="planning-actions">
            <button type="button" className="secondary-button" aria-haspopup="dialog" disabled={busy} aria-disabled={busy} onClick={() => {mutation.reset(); setAssigning(id);}}>Разпредели пътници</button>

          </div>}
        </li>;
      })}</ul>

    </>}
    {assigning && data && data.vehicles[assigning] && <AssignmentDialog title={'Пътници · ' + data.vehicles[assigning].label}
      capacity={data.vehicles[assigning].passengerSeats} busy={busy} error={mutation.error} onClose={() => setAssigning(null)}
      people={data.people.filter(person => !Object.values(data.vehicles).some(car => car.driverAthleteId === person.athleteId) && (!data.assignments[person.athleteId] || data.assignments[person.athleteId] === assigning))
        .map(person => ({id: person.athleteId, name: person.name, assigned: data.assignments[person.athleteId] === assigning}))}
      onAssign={(id, assigned) => mutation.mutate(() => planning.assign(scope, eventId, id, data.revision, assigned ? assigning : null))} />}
    {editor && <Modal title={editor.vehicle ? 'Редактирай колата' : 'Добави кола'} busy={busy} onClose={() => setEditor(null)}>
      <EventFeedback error={mutation.error} retry={reload} />
      <form className="form-grid wide event-form" onSubmit={save}>
        <EventField label="Кола / обозначение"><input className="input" name="label" required maxLength={100} defaultValue={editor.vehicle?.label} placeholder="Кола 1 · СА 1234" /></EventField>
        <EventFeedback pending={members.isLoading} error={members.error} retry={() => void members.refetch()} />
        <SearchSelect label="Шофьор от клуба (по избор)" value={driverId} emptyLabel="Външен шофьор / въведи ръчно"
          options={members.data?.filter(member => member.isActive).map(member => ({value: member.id, label: [member.firstName, member.middleName, member.lastName].filter(Boolean).join(' ')})) ?? []}
          onChange={id => {setDriverId(id); const member = members.data?.find(row => row.id === id);
            setDriverName(member ? [member.firstName, member.middleName, member.lastName].filter(Boolean).join(' ') : '');
            setDriverPhone(member?.phone ?? '');}} />
        <EventField label="Шофьор"><input className="input" name="driverName" required maxLength={255} value={driverName} onChange={event => setDriverName(event.target.value)} placeholder="Бащата на Иван · Георги Петров" /></EventField>
        <EventField label="Телефон (по избор)"><input className="input" name="driverPhone" type="tel" maxLength={60} value={driverPhone} onChange={event => setDriverPhone(event.target.value)} /></EventField>
        <EventField label="Места за пътници (без шофьора)"><input className="input" name="passengerSeats" type="number" required min={1} max={100} defaultValue={editor.vehicle?.passengerSeats ?? 3} /></EventField>
        <EventField label="Място и час на тръгване (по избор)"><input className="input" name="departure" maxLength={255} defaultValue={editor.vehicle?.departure ?? ''} placeholder="Пред залата, 07:30" /></EventField>
        <EventField label="Бележки (по избор)"><textarea className="input" name="notes" maxLength={2000} defaultValue={editor.vehicle?.notes ?? ''} /></EventField>
        <button type="submit" className="primary-button" disabled={busy} aria-disabled={busy}>{busy ? 'Записване…' : 'Запази колата'}</button>
      </form>
    </Modal>}
  </section>;
}
