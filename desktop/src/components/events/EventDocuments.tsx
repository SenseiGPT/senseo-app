import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { eventPlanningApi } from '../../api/eventPlanning';
import { athletesApi, documentsApi } from '../../api/services';
import type { EventScope } from '../../types/events';
import { Modal } from '../Modal';
import { EventField } from './EventField';
import { EventFeedback } from './EventFeedback';
import { SearchSelect } from './SearchSelect';
import { WidgetActions } from '../WidgetActions';
import { PAGE_SIZE, Pagination, pageItems } from '../Pagination';

interface EventDocumentsProps { scope: EventScope; eventId: string; isAdmin: boolean; planning?: typeof eventPlanningApi; membersApi?: Pick<typeof athletesApi, 'getAll'>; filesApi?: {download: typeof documentsApi.download; delete: (id: string, revision: number) => Promise<unknown>} }

export function EventDocuments({ scope, eventId, isAdmin, planning = eventPlanningApi, membersApi = athletesApi, filesApi = documentsApi }: EventDocumentsProps) {
  const client = useQueryClient();
  const [uploading, setUploading] = useState(false);
  const [athleteId, setAthleteId] = useState('');
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const key = ['documents', scope, eventId];
  const query = useQuery({queryKey: key, queryFn: () => planning.documents(scope, eventId), enabled: isAdmin});
  const people = useQuery({queryKey: ['event-travel', scope, eventId],
    queryFn: () => planning.travel(scope, eventId), enabled: isAdmin});
  const members = useQuery({queryKey: ['athletes'], queryFn: membersApi.getAll, enabled: isAdmin});
  const upload = useMutation({
    mutationFn: ({title, file, note}: {title: string; file: File; note: string}) =>
      planning.upload(scope, eventId, title, file, athleteId, note),
    onSuccess: () => { setUploading(false); setPage(1); void client.invalidateQueries({queryKey: ['documents']}); },
  });
  const archive = useMutation({mutationFn: async ({id, revision}: {id: string; revision: number}) => { await filesApi.delete(id, revision); },
    onSuccess: () => { void client.invalidateQueries({queryKey: ['documents']}); }});
  const download = useMutation({mutationFn: filesApi.download});
  const save = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const file = form.get('file');
    if (file instanceof File && file.size > 0) upload.mutate({title: String(form.get('title')), file, note: String(form.get('note'))});
  };
  const names = new Map(members.data?.map(person => [person.id,
    [person.firstName, person.middleName, person.lastName].filter(Boolean).join(' ')]));
  people.data?.people.forEach(person => names.set(person.athleteId, person.name));
  const documents = query.data?.filter(document => (filter === 'all' || (filter === 'general' ? !document.athleteId : document.athleteId === filter))
    && [document.title, document.fileName].join(' ').toLocaleLowerCase('bg').includes(search.trim().toLocaleLowerCase('bg'))) ?? [];
  const documentPeople = [...new Set(query.data?.map(document => document.athleteId).filter(Boolean))];
  const filterOptions = [{value: 'all', label: 'Всички документи'}, {value: 'general', label: 'Общи за събитието'},
    ...documentPeople.map(id => ({value: id, label: names.get(id) ?? 'Участник · ' + id.slice(0, 8)}))];

  if (!isAdmin) return <p className="empty-card">Документите са достъпни за администраторите на клуба.</p>;
  return <section className="planning-section" aria-label="Документи за събитието">
    <header className="section-heading">
      <div><h3>Всичко на едно място</h3><p className="muted">Общи документи и файлове за отделните участници.</p></div>
      <button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => {
        upload.reset(); setAthleteId(''); setUploading(true);
      }}>Качи документ +</button>
    </header>
    <EventFeedback pending={query.isLoading} error={query.error} retry={() => void query.refetch()} />
    <EventFeedback error={archive.error || download.error} />
    {upload.isSuccess && <p className="success-message" role="status">Документът е качен.</p>}
    {archive.isSuccess && <p className="success-message" role="status">Документът е архивиран.</p>}
    {query.data && <>
      <div className="planning-filters">
        <EventField label="Търси документ"><input className="input" type="search" value={search}
          onChange={event => {setSearch(event.target.value); setPage(1);}} /></EventField>
        <SearchSelect label="Документи за" value={filter} options={filterOptions} emptyLabel="Избери обхват"
          onChange={value => {setFilter(value || 'all'); setPage(1);}} />
      </div>
      {documents.length === 0 ? <p className="empty-card">{query.data.length ? 'Няма документи за това търсене.' : 'Все още няма документи за събитието. Качи програма, декларация или файл за участник.'}
        {query.data.length > 0 && <button type="button" className="secondary-button" onClick={() => {setSearch(''); setFilter('all');}}>Изчисти филтрите</button>}</p>
        : <ul className="planning-rows">{pageItems(documents, page).map(document => <li key={document.id} className="widget-action-host">
          <WidgetActions label={document.title || document.fileName} busy={archive.isPending} removeLabel="Архивирай"
            description={'Да се архивира ли „' + (document.title || document.fileName) + '“? Файлът ще бъде скрит от активните документи.'}
            onRemove={() => archive.mutateAsync(document)} />
          <div className="document-name"><strong>{document.title || document.fileName}</strong>
            <p className="muted">{document.athleteId ? names.get(document.athleteId) ?? 'Документ за участник' : 'Общ документ'} · {document.fileName}</p>
            {document.note && <p className="planning-note">{document.note}</p>}
          </div>
          <div className="planning-actions">
            <button type="button" className="secondary-button" disabled={download.isPending} aria-disabled={download.isPending}
              onClick={() => download.mutate(document)}>Изтегли</button>

          </div>
        </li>)}</ul>}
      <Pagination page={page} total={documents.length} pageSize={PAGE_SIZE} onPageChange={setPage} label="Документи" />
    </>}
    {uploading && <Modal title="Качи документ за събитието" busy={upload.isPending} onClose={() => setUploading(false)}>
      <EventFeedback error={upload.error} />
      <EventFeedback pending={people.isLoading} error={people.error} retry={() => void people.refetch()} />
      <form className="form-grid wide event-form" onSubmit={save}>
        <EventField label="Име на документа"><input className="input" name="title" required maxLength={240} placeholder="Декларация за участие" /></EventField>
        <SearchSelect label="За кого е документът" value={athleteId} onChange={setAthleteId} emptyLabel="Общ за събитието"
          options={people.data?.people.map(person => ({value: person.athleteId, label: person.name})) ?? []} />
        <EventField label="Файл"><input className="input" name="file" type="file" required /></EventField>
        <EventField label="Бележка (по избор)"><textarea className="input" name="note" maxLength={2000} /></EventField>
        <button type="submit" className="primary-button" disabled={upload.isPending} aria-disabled={upload.isPending}>{upload.isPending ? 'Качване…' : 'Качи документа'}</button>
      </form>
    </Modal>}
  </section>;
}
