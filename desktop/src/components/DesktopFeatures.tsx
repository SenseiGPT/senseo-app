import { WidgetActions } from './WidgetActions';
import { Select } from './Select';
import { useEffect, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { athletesApi, documentsApi, photosApi, trainingApi, AttendanceStatus, EventDto } from '../api/services';
import { AthleteResponse, DocumentResponse, DocumentType } from '../types/api';
import { getErrorMessage } from '../lib/errors';
import { formatDate, formatMonth } from '../lib/format';
import { attendanceLabel, documentTypeLabel, eventStatusLabel, trainingGroupLabel, weekdayLabel } from '../lib/labels';
import type { localAthletes } from '../api/localAthletes';
import { Modal } from './Modal';
import { PAGE_SIZE, pageItems, Pagination } from './Pagination';
import { ExerciseLibrary, SessionExercisePopup } from './Exercises';

const DOCUMENT_TYPES: DocumentType[] = ['MEDICAL_CERTIFICATE', 'WAIVER', 'ID_COPY', 'FEDERATION_LICENSE', 'GENERATED_REPORT', 'PHOTO', 'OTHER'];
const cn = (...classes: (string | false | undefined)[]) => classes.filter(Boolean).join(' ');

function Feedback({ error }: { error: unknown }) {
  return error ? <p className="error-banner" role="alert">{getErrorMessage(error)}</p> : null;
}
function Pending({ label }: { label: string }) {
  return <div className="state-card loading-state" role="status"><span>{label}</span><div className="skeleton-grid"><i /><i /></div></div>;
}
interface AthletePhotoSource {
  get(id: string): Promise<Blob | null>;
  upload(id: string, photo: File): Promise<unknown>;
}

export function AthleteAvatar({ athlete, large = false, localPhotos }: { athlete: Pick<AthleteResponse, 'id' | 'firstName' | 'lastName' | 'photoUrl' | 'photoFileId'>; large?: boolean; localPhotos?: AthletePhotoSource }) {
  const photo = useQuery({queryKey: ['athlete-photo', athlete.id], queryFn: () => (localPhotos ?? photosApi).get(athlete.id), staleTime: 300000, retry: false, enabled: !localPhotos || Boolean(athlete.photoFileId)});
  const [url, setUrl] = useState<string>();
  const [failedSource, setFailedSource] = useState<string>();
  useEffect(() => {
    if (!photo.data) { setUrl(undefined); return; }
    const objectUrl = URL.createObjectURL(photo.data); setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [photo.data]);
  const driveId = athlete.photoFileId;
  const legacyPhoto = !localPhotos && driveId && /^[a-zA-Z0-9_-]{15,}$/.test(driveId) && !/^[0-9a-f-]{36}$/i.test(driveId)
    ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveId)}&sz=w512` : undefined;
  const source = url || athlete.photoUrl || legacyPhoto;
  return <span className={cn('avatar', 'athlete-avatar', large && 'athlete-avatar-large')} title={photo.isError ? "Снимката не е налична" : undefined}>
    {source && source !== failedSource ? <img src={source} alt={`${athlete.firstName} ${athlete.lastName}`} onError={() => setFailedSource(source)} /> : <span aria-label={`${athlete.firstName} ${athlete.lastName}`}>{athlete.firstName[0]}{athlete.lastName[0]}</span>}
  </span>;
}
export function AthletePhotoEditor({ athlete, localPhotos }: { athlete: AthleteResponse; localPhotos?: AthletePhotoSource }) {
  const client = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const upload = useMutation({mutationFn: (file: File) => (localPhotos ?? photosApi).upload(athlete.id, file), onSuccess: () => {
    void client.invalidateQueries({queryKey: ['athlete-photo', athlete.id]});
    void client.invalidateQueries({queryKey: localPhotos ? ['athletes'] : ['athletes', athlete.id]});
  }});
  return <div className="photo-editor">
    <AthleteAvatar athlete={athlete} localPhotos={localPhotos} large />
    <div><label className="field-label" htmlFor="profile-photo">Профилна снимка</label>
      <input ref={input} id="profile-photo" className="input" type="file" accept={localPhotos ? 'image/jpeg,image/png' : 'image/*'} disabled={upload.isPending} onChange={event => {
        const file = event.target.files?.[0]; if (file) upload.mutate(file); event.target.value = '';
      }} />
      <p className="muted" role="status">{upload.isPending ? "Качване на снимката…" : upload.isSuccess ? "Профилната снимка е обновена." : localPhotos ? 'Избери JPG или PNG до 16 MB.' : "Изберете снимка за профила на члена."}</p>
      <Feedback error={upload.error} />
    </div>
  </div>;
}
export function DocumentUploadForm({ onDone, onBusyChange, legal = false, local }: { onDone: (uploaded?: boolean) => void; onBusyChange: (busy: boolean) => void; legal?: boolean; local?: ReturnType<typeof localAthletes> }) {
  const client = useQueryClient();
    const athletes = useQuery({queryKey: ['athletes'], queryFn: local?.getAll ?? athletesApi.getAll});
  const [athleteId, setAthleteId] = useState('');
  const [type, setType] = useState<DocumentType>(legal ? 'OTHER' : 'MEDICAL_CERTIFICATE');
  const [file, setFile] = useState<File | null>(null);
  const [expiry, setExpiry] = useState('');
  const [note, setNote] = useState('');
  const [title,setTitle] = useState('');
  const upload = useMutation({mutationFn: () => {
    if (!title.trim()) throw new Error("Въведете име на документа.");
    if (!file) throw new Error("Изберете файл за качване.");
    return (local?.documents ?? documentsApi).upload({athleteId: legal ? undefined : athleteId || undefined, title, category: legal ? 'CLUB_LEGAL' : undefined, type, file, expiresAt: expiry || undefined, note});
  }, onSuccess: () => {
    void client.invalidateQueries({queryKey: ['documents']});
    if (athleteId) { void client.invalidateQueries({queryKey: ['athletes', athleteId, 'documents']}); void client.invalidateQueries({queryKey: ['athlete-photo', athleteId]}); }
    onDone(true);
  }});
  useEffect(() => { onBusyChange(upload.isPending); }, [upload.isPending, onBusyChange]);
  return <form className="panel form-grid wide" onSubmit={event => {event.preventDefault(); upload.mutate();}}>

    <div className="field"><label className="field-label" htmlFor="document-title">Име на документа</label><input id="document-title" className="input" required value={title} onChange={event=>setTitle(event.target.value)} placeholder="Клубен одит 2026"/></div>
    {!legal && <><div className="field"><label htmlFor="document-athlete" className="field-label">Прикачи към</label><Select id="document-athlete" className="input" value={athleteId} onChange={event => setAthleteId(event.target.value)}><option value="">Клубен документ</option>{athletes.data?.map(a => <option key={a.id} value={a.id}>{[a.firstName,a.middleName,a.lastName].filter(Boolean).join(' ')}</option>)}</Select></div>
    <Feedback error={athletes.error} /></>}
    <div className="field"><label htmlFor="document-type" className="field-label">Вид документ</label><Select id="document-type" className="input" value={type} onChange={event => setType(event.target.value as DocumentType)}>{DOCUMENT_TYPES.map(t => <option key={t} value={t}>{documentTypeLabel[t]}</option>)}</Select></div>
    <div className="field"><label htmlFor="document-file" className="field-label">Файл</label><input id="document-file" className="input" type="file" required onChange={event => setFile(event.target.files?.[0] || null)} /></div>
    <div className="field"><label htmlFor="document-expiry" className="field-label">Срок на валидност (по избор)</label><input id="document-expiry" className="input" type="date" value={expiry} onChange={event => setExpiry(event.target.value)} /></div>
    <div className="field"><label htmlFor="document-note" className="field-label">Бележка (по избор)</label><textarea id="document-note" className="input" value={note} onChange={event => setNote(event.target.value)} /></div>
    <Feedback error={upload.error} />
    <button type="submit" className="primary-button" disabled={upload.isPending}>{upload.isPending ? 'Uploading…' : "Качи документ"}</button>
  </form>;
}
export function DocumentsPage({ onOpenAthlete, initialScope = 'all', local }: { onOpenAthlete: (id: string) => void; initialScope?: 'all'|'legal'; local?: ReturnType<typeof localAthletes> }) {
  const client = useQueryClient();
  const isAdmin = true;
  const source = local?.documents ?? documentsApi;
  const [showUpload, setShowUpload] = useState(false);
  const [uploadBusy, setUploadBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<'all' | 'expiring' | 'legal' | 'athletes'>(initialScope);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const documents = useQuery({queryKey: ['documents', 'all', 'local'], queryFn: source.getAll, enabled: isAdmin});
  const download = useMutation({mutationFn: source.download});
  const archive = useMutation({mutationFn: async (document: DocumentResponse) => { await source.delete(document.id, document.revision); }, onSuccess: () => {
    void client.invalidateQueries({queryKey: ['documents']}); void client.invalidateQueries({queryKey: ['athletes']}); setNotice("Документът е архивиран.");
  }});
  if(!isAdmin) return <p className="error-banner" role="alert">Само администраторите на клуба имат достъп до документите.</p>;
  const cutoff = new Date(); cutoff.setDate(cutoff.getDate() + 30);
  const rows = (documents.data || []).filter(d => (!search || `${d.title || ''} ${d.fileName} ${d.documentType}`.toLowerCase().includes(search.toLowerCase())) &&
    (filter === 'all' || (filter === 'legal' ? d.category === 'CLUB_LEGAL' : filter === 'athletes' ? d.category !== 'CLUB_LEGAL' && !!d.athleteId : d.expiresAt && new Date(`${d.expiresAt}T00:00:00`) <= cutoff)));
  return <section className="page-stack"><header className="page-header"><div><p className="eyebrow">Клубна библиотека</p><h2>Документи</h2><p className="page-description">{filter === 'legal' ? 'Правни документи и одити само за администратори, отделно от документите на членовете.' : "Документите на членовете и клуба на едно място."}</p></div><button type="button" className="primary-button" aria-haspopup="dialog" onClick={() => {setShowUpload(true);setNotice('');}}>Добави документ +</button></header>
    {showUpload && <Modal title={filter === 'legal' ? "Добави правен документ" : "Добави документ"} busy={uploadBusy} onClose={() => setShowUpload(false)}><DocumentUploadForm local={local} legal={filter === 'legal'} onBusyChange={setUploadBusy} onDone={uploaded => {setShowUpload(false);setUploadBusy(false);setNotice(uploaded ? "Документът е качен." : '');}} /></Modal>}
    {notice && <p className="success-message" role="status">{notice}</p>}
    <div className="library-toolbar"><div className="segmented-control" aria-label="Филтър за документи">{(['all','athletes','legal','expiring'] as const).map(f => <button key={f} type="button" className={cn('secondary-button',filter === f && 'is-current')} aria-pressed={filter === f} onClick={() => { setFilter(f); setPage(1); }}>{f === 'all' ? "Всички документи" : f === 'athletes' ? "Документи на членове" : f === 'legal' ? "Правни документи и одити" : "Изтичат до 30 дни"}</button>)}</div><div className="field"><label htmlFor="document-search" className="field-label">Търси документи</label><input id="document-search" className="input" placeholder="Име или вид документ" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></div></div>
    <Feedback error={documents.error || download.error || archive.error} />
    {documents.isError && <button type="button" className="secondary-button" onClick={() => void documents.refetch()}>Опитай отново</button>}
    {documents.isLoading ? <Pending label="Зареждане на документите…" /> : <section className="panel"><div className="section-heading"><h3>{filter === 'legal' ? "Правни документи и одити · Само за администратори" : filter === 'athletes' ? "Документи на членове" : filter === 'all' ? "Библиотека с документи" : "Изисква внимание"}</h3></div><div className="data-list">{pageItems(rows, page).map(d => <article key={d.id} className="list-row action-row widget-action-host"><div className="document-name"><strong>{d.title || d.fileName}</strong><p className="muted">{d.category === 'CLUB_LEGAL' ? "Правен документ само за администратори" : documentTypeLabel[d.documentType]} · {d.expiresAt ? `Изтича на ${formatDate(d.expiresAt)}` : "Без срок на валидност"}</p>{d.athleteId && <button type="button" className="text-button-inline" onClick={() => onOpenAthlete(d.athleteId)}>Виж члена ↗</button>}</div><div className="row-actions"><button type="button" className="secondary-button" disabled={download.isPending} onClick={() => download.mutate(d)}>Изтегли</button><WidgetActions label={d.title || d.fileName} removeLabel="Архивирай" busy={archive.isPending}
      description={'Да се архивира ли „' + (d.title || d.fileName) + '“? Документът ще бъде скрит от активната библиотека.'}
      onRemove={() => archive.mutateAsync(d)} /></div></article>)}</div><Pagination total={rows.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="документите" />{!rows.length && !documents.isError && <div className="empty-card"><h3>{search || filter === 'expiring' ? "Няма съвпадащи документи" : "Начало на библиотеката"}</h3><p>{search || filter === 'expiring' ? "Покажете всички документи или изчистете търсенето." : "Качете клубен документ или го прикачете към член."}</p><button type="button" className="secondary-button" onClick={() => {if(search || filter === 'expiring'){setSearch('');setFilter('all');}else setShowUpload(true);}}>{search || filter === 'expiring' ? "Изчисти филтрите" : "Добави първия документ"}</button></div>}</section>}
  </section>;
}

const DAYS = ['MONDAY','TUESDAY','WEDNESDAY','THURSDAY','FRIDAY','SATURDAY','SUNDAY'];
function TrainingGenerator({ month, onBusyChange, local }: {month: string; onBusyChange: (busy: boolean) => void; local?: ReturnType<typeof localAthletes>}) {
  const client = useQueryClient();
  const [group,setGroup] = useState('BIG_GROUP');
  const [days,setDays] = useState(['MONDAY','WEDNESDAY','FRIDAY']);
  const [start,setStart] = useState('19:00'); const [end,setEnd] = useState('20:30'); const [location,setLocation] = useState('');
  const generate = useMutation({mutationFn: () => {if(!days.length) throw new Error("Изберете поне един тренировъчен ден."); if(end <= start) throw new Error("Крайният час трябва да е след началния."); const [year,number] = month.split('-').map(Number); return (local?.training ?? trainingApi).generate({year,month:number,programGroup:group,trainingDays:days,startTime:start,endTime:end,location});}, onSuccess: () => {void client.invalidateQueries({queryKey: ['training']});void client.invalidateQueries({queryKey:['training-events']});}});
  useEffect(() => { onBusyChange(generate.isPending); }, [generate.isPending, onBusyChange]);
  return <form className="panel form-grid wide" onSubmit={event => {event.preventDefault();generate.mutate();}}><div className="field"><label htmlFor="training-group" className="field-label">Тренировъчна група</label><Select autoFocus id="training-group" className="input" value={group} onChange={event=>setGroup(event.target.value)}><option value="BIG_GROUP">Голяма група</option><option value="SMALL_GROUP">Малка група</option></Select></div><fieldset className="weekday-picker"><legend className="field-label">Тренировъчни дни</legend>{DAYS.map(day=><label key={day}><input type="checkbox" checked={days.includes(day)} onChange={event=>setDays(current=>event.target.checked?[...current,day]:current.filter(d=>d!==day))} />{weekdayLabel[day]}</label>)}</fieldset><div className="field"><label htmlFor="training-start" className="field-label">Начален час</label><input id="training-start" className="input" type="time" required value={start} onChange={event=>setStart(event.target.value)} /></div><div className="field"><label htmlFor="training-end" className="field-label">Краен час</label><input id="training-end" className="input" type="time" required value={end} onChange={event=>setEnd(event.target.value)} /></div><div className="field"><label htmlFor="training-location" className="field-label">Място (по избор)</label><input id="training-location" className="input" value={location} onChange={event=>setLocation(event.target.value)} /></div><Feedback error={generate.error} />{generate.isSuccess && <p role="status" className="success-message">Създадени: {generate.data.createdSessions}. Пропуснати съществуващи: {generate.data.skippedExistingSessions}.</p>}<button type="submit" className="primary-button" disabled={generate.isPending}>{generate.isPending?"Генериране…":"Генерирай тренировки"}</button></form>;
}
function TrainingSession({ event, onBack, onOpenAthlete, local }: {event: EventDto; onBack: () => void; onOpenAthlete: (id: string)=>void; local?: ReturnType<typeof localAthletes>}) {
  const client = useQueryClient();
  const plan = useQuery({queryKey:['training','plan',event.id],queryFn:()=>(local?.training ?? trainingApi).getPlan(event.id)});
  const roster = useQuery({queryKey:['training','roster',event.id],queryFn:()=>(local?.training ?? trainingApi).getRoster(event.id)});
  const attendance = useQuery({queryKey:['training','attendance',event.id],queryFn:()=>(local?.training ?? trainingApi).getAttendance(event.id)});
  const [notice,setNotice] = useState('');
  const [showExercise,setShowExercise] = useState(false);
  const record = useMutation({mutationFn: ({athleteId,status}:{athleteId:string;status:AttendanceStatus}) => (local?.training ?? trainingApi).record(event.id,athleteId,status,attendance.data?.find(a=>a.athleteId===athleteId)?.revision), onSuccess:()=>{void client.invalidateQueries({queryKey:['training','attendance',event.id]});void client.invalidateQueries({queryKey:['training','roster',event.id]});setNotice("Присъствието е записано.");}});
  return <div className="page-stack"><button type="button" className="secondary-button back-button" onClick={onBack}>← Всички тренировки</button><section className="panel"><p className="eyebrow">{formatDate(event.eventDate)} · {event.startTime?.slice(0,5) || "Часът не е уточнен"}</p><h3>{event.title}</h3><p className="muted">{event.location || "Няма зададено място"} · {trainingGroupLabel[plan.data?.programGroup || ''] || "Тренировки"} · {eventStatusLabel[event.status] || event.status}</p></section><Feedback error={plan.error || roster.error || attendance.error || record.error} />{(plan.isError || roster.isError || attendance.isError) && <button type="button" className="secondary-button" onClick={()=>{void plan.refetch();void roster.refetch();void attendance.refetch();}}>Презареди тренировката</button>}
    {plan.isLoading ? <Pending label="Зареждане на плана…"/> : plan.data && <section className="panel"><div className="section-heading"><h3>План на тренировката</h3>{event.status !== 'CANCELLED' && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={()=>setShowExercise(true)}>Добави упражнение +</button>}</div><ol className="exercise-list">{[...(plan.data.items || [])].sort((a,b)=>a.sequenceOrder-b.sequenceOrder).map(item=><li key={item.id}><strong>{item.exerciseName || "Упражнение"}</strong><p className="muted">{item.durationMin ? `${item.durationMin} мин` : "Няма зададена продължителност"}{item.notes ? ` · ${item.notes}`:''}</p></li>)}</ol>{!plan.data.items?.length && <p className="empty-card">Все още няма упражнения. Добавете упражнение, за да създадете плана.</p>}</section>}
    {showExercise && plan.data && <SessionExercisePopup local={local?.exercises} sessionId={event.id} revision={plan.data.revision} onClose={()=>setShowExercise(false)} onAdded={()=>{setShowExercise(false);setNotice("Упражнението е добавено към тренировката.");}}/>}
    <section className="panel"><div className="section-heading"><h3>Присъствие</h3></div>{notice && <p role="status" className="success-message">{notice}</p>}{roster.isLoading ? <Pending label="Зареждане на присъствието…"/> : <div className="data-list">{roster.data?.map(row=><div key={row.athleteId} className="list-row attendance-row"><button type="button" className="text-button-block" onClick={()=>onOpenAthlete(row.athleteId)}>{row.firstName} {row.lastName}</button><div className="field"><label htmlFor={`attendance-${row.athleteId}`} className="field-label">Статус на присъствие</label><Select id={`attendance-${row.athleteId}`} className="input" disabled={event.status === 'CANCELLED' || record.isPending || attendance.isLoading || attendance.isError} value={attendance.data?.find(a=>a.athleteId===row.athleteId)?.attendanceStatus || row.attendanceStatus || 'REGISTERED'} onChange={e=>record.mutate({athleteId:row.athleteId,status:e.target.value as AttendanceStatus})}>{['REGISTERED','PRESENT','ABSENT','EXCUSED','LATE'].map(status=><option disabled={status === 'REGISTERED'} key={status} value={status}>{attendanceLabel[status] || status}</option>)}</Select></div></div>)}</div>}{!roster.isLoading && !roster.isError && !roster.data?.length && <p className="empty-card">В тренировъчната група няма членове. Добавете ги към групата, за да се появяват в бъдещите тренировки.</p>}</section>
  </div>;
}
export function TrainingPage({onOpenAthlete, local}: {onOpenAthlete: (id:string) => void; local?: ReturnType<typeof localAthletes>}) {
  const [month,setMonth] = useState(() => {const now = new Date();return `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}`;});
  const [page, setPage] = useState(1);
  const [selected,setSelected] = useState<EventDto|null>(null);
  const [tab,setTab] = useState<'sessions' | 'exercises'>('sessions');
  const [showGenerate,setShowGenerate] = useState(false);
  const [generateBusy,setGenerateBusy] = useState(false);
  const sessions = useQuery({queryKey:['training-events'],queryFn:local?.training.getAll ?? trainingApi.getAll});
  const rows = sessions.data?.filter(event=>event.eventDate.startsWith(month)) || [];
  return <section className="page-stack">
    <header className="page-header">
      <div><p className="eyebrow">Тренировки с цел</p><h2>{selected ? "Тренировка" : "Тренировки"}</h2><p className="page-description">Планове, упражнения и присъствие.</p></div>
      {!selected && tab === 'sessions' && <button type="button" className="primary-button" aria-haspopup="dialog" onClick={()=>setShowGenerate(true)}>Планирай тренировки +</button>}
    </header>
    {selected ? <TrainingSession local={local} event={selected} onBack={()=>setSelected(null)} onOpenAthlete={onOpenAthlete}/> : <>
      <div className="segmented-control" role="group" aria-label="Изглед на тренировките">
        <button type="button" className={cn('secondary-button', tab === 'sessions' && 'is-current')} aria-pressed={tab === 'sessions'} onClick={()=>setTab('sessions')}>Тренировки</button>
        <button type="button" className={cn('secondary-button', tab === 'exercises' && 'is-current')} aria-pressed={tab === 'exercises'} onClick={()=>setTab('exercises')}>Упражнения</button>
      </div>
      {tab === 'exercises' ? <ExerciseLibrary local={local?.exercises}/> : <>
        {showGenerate && <Modal title={`Планиране за ${formatMonth(month)}`} busy={generateBusy} onClose={()=>setShowGenerate(false)}><TrainingGenerator local={local} key={month} month={month} onBusyChange={setGenerateBusy}/></Modal>}
        <div className="field month-picker"><label htmlFor="training-month" className="field-label">Месец на тренировките</label><input id="training-month" className="input" type="month" required value={month} onChange={event=>{if(event.target.value){setMonth(event.target.value);setPage(1);}}} /></div>
        <Feedback error={sessions.error}/>
        {sessions.isError && <button type="button" className="secondary-button" onClick={()=>void sessions.refetch()}>Опитай отново</button>}
        {sessions.isLoading ? <Pending label="Loading training sessions…"/> : <section className="panel">
          <div className="section-heading"><h3>{formatMonth(month)}</h3></div>
          <div className="data-list">{pageItems(rows, page).map(event=><button type="button" key={event.id} className="list-row list-row-button training-event" onClick={()=>setSelected(event)}><span className="session-day">{event.eventDate.slice(-2)}</span><span className="athlete-row-name"><strong>{event.title}</strong><span className="muted">{event.startTime?.slice(0,5) || "Часът не е уточнен"}{event.endTime?`–${event.endTime.slice(0,5)}`:''} · {event.location || "Няма зададено място"}</span></span><span className="soft-badge">{eventStatusLabel[event.status] || event.status}</span><span aria-hidden="true">↗</span></button>)}</div>
          <Pagination total={rows.length} page={page} pageSize={PAGE_SIZE} onPageChange={setPage} label="тренировките" />
          {!rows.length && !sessions.isError && <div className="empty-card"><h3>Няма тренировки този месец</h3><p>Генерирайте месечен график за тренировките и групите им.</p><button type="button" className="secondary-button" onClick={()=>setShowGenerate(true)}>Планирай тренировки</button></div>}
        </section>}
      </>}
    </>}
  </section>;
}
