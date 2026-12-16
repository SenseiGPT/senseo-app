import { WidgetActions } from './components/WidgetActions';
import { AppVersion } from './components/AppVersion';
import { Select } from './components/Select';
import { CampsPage } from './components/camps/CampsPage';
import { EventTransport } from './components/events/EventTransport';
import { EventDocuments } from './components/events/EventDocuments';
import { ExamsPage } from './components/exams/ExamsPage';
import { FormEvent, ReactNode, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { athletesApi, documentsApi, paymentsApi, tournamentsApi } from './api/services';
import { localAthletes } from './api/localAthletes';
import {
  beltRankDisplayName,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatDaysUntil,
  formatMonth,
  getGreeting,
  getMonthKey,
} from './lib/format';
import { getErrorMessage } from './lib/errors';
import { ageCategoryLabel, documentTypeLabel, tournamentTypeLabel, weightCategoryLabel } from './lib/labels';
import { Modal } from './components/Modal';
import { BeltBadge } from './components/BeltBadge';
import { PAGE_SIZE, pageItems, Pagination } from './components/Pagination';
import { TournamentPhotos } from './components/TournamentPhotos';
import { readWorkspacePreferences, WorkspaceSettingsPage, type WorkspacePreferences } from './components/WorkspaceSettingsPage';
import { LocalBackups, type BackupControls } from './components/LocalBackups';
import { LocalSecurity, type PasswordControls } from './components/LocalSecurity';
import { LocalUpdates, type LocalUpdateControls } from './components/LocalUpdates';
import { AthleteAvatar, AthletePhotoEditor, DocumentsPage, TrainingPage } from './components/DesktopFeatures';
import {
  AgeCategory,
  AthleteRegistrationRequest,
  AthleteUpdateRequest,
  AthleteResponse,
  GuardianRequest,
  GuardianRelation,
  DocumentType,
  PaymentResponse,
  TournamentEntryRequest,
  TournamentEntryUpdateRequest,
  TournamentRequest,
  TournamentType,
  WeightCategory,
} from './types/api';

function cn(...classes: (string | false | undefined)[]) { return classes.filter(Boolean).join(' '); }

type ViewKey = 'athletes' | 'payments' | 'tournaments' | 'exams' | 'camps' | 'documents' | 'training' | 'settings';

const VIEW_LABELS: Record<ViewKey, string> = {
  athletes: "Членове",
  payments: "Плащания",
  tournaments: "Турнири",
  exams: "Изпити",
  camps: "Лагери",
  documents: "Документи",
  training: "Тренировки",
  settings: "Настройки",
};

const DOCUMENT_TYPES: DocumentType[] = [
  'PHOTO',
  'WAIVER',
  'MEDICAL_CERTIFICATE',
  'ID_COPY',
  'FEDERATION_LICENSE',
  'GENERATED_REPORT',
  'OTHER',
];

const GUARDIAN_RELATIONS: { value: GuardianRelation; label: string }[] = [
  { value: 'MOTHER', label: 'Майка' },
  { value: 'FATHER', label: 'Баща' },
  { value: 'GUARDIAN', label: 'Настойник' },
  { value: 'OTHER', label: 'Друго' },
];

function guardianRelationLabel(relation?: GuardianRelation): string {
  return GUARDIAN_RELATIONS.find(option => option.value === relation)?.label ?? 'Не е посочена връзка';
}

type GuardianForm = Omit<GuardianRequest, 'relation'> & {
  relation: GuardianRelation | '';
  id?: string;
  revision?: number;
};

const AGE_CATEGORIES: AgeCategory[] = ['U8', 'U10', 'U12', 'U14', 'U16', 'U18', 'MEN', 'WOMEN', 'VETERAN', 'SECOND_DIVISION'];
const WEIGHT_CATEGORIES: WeightCategory[] = [
  'U20', 'U25', 'U30', 'U35', 'U40', 'U45', 'U50', 'U55', 'U60', 'U65', 'U70', 'U75', 'U80', 'U85', 'U90', 'OVER90',
];

const PLACEMENT_OPTIONS = [
  { value: '1', label: '1-во място' },
  { value: '2', label: '2-ро място' },
  { value: '3', label: '3-то място' },
  { value: '4', label: '4-то място' },
  { value: '5', label: '5-о място' },
  { value: '6', label: '6-о място' },
  { value: '7', label: '7-о място' },
  { value: '8', label: '8-о място' },
] as const;

function formatPlacement(placement?: string) {
  if (!placement) return "Без класиране";
  return PLACEMENT_OPTIONS.find((option) => option.value === placement)?.label ?? placement;
}

function createEmptyAthleteForm(): AthleteRegistrationRequest {
  return {
    firstName: '',
    middleName: '',
    personalId: '',
    lastName: '',
    dateOfBirth: '',
    phone: '',
    email: '',
    address: '',
    beltRank: 'WHITE',
    clubJoinDate: '',
    generalNotes: '',
    guardians: [],
  };
}

function createMemberEditForm(member: AthleteResponse): AthleteUpdateRequest {
  return {
    revision: member.revision,
    firstName: member.firstName,
    middleName: member.middleName ?? '',
    lastName: member.lastName,
    dateOfBirth: member.dateOfBirth,
    personalId: member.personalId ?? '',
    gender: member.gender ?? '',
    programGroup: member.programGroup ?? '',
    phone: member.phone ?? '',
    email: member.email ?? '',
    address: member.address ?? '',
    clubJoinDate: member.clubJoinDate ?? '',
    emergencyContactName: member.emergencyContactName ?? '',
    emergencyContactPhone: member.emergencyContactPhone ?? '',
    generalNotes: member.generalNotes ?? '',
  };
}

function createEmptyTournamentForm(): TournamentRequest {
  return {
    name: '',
    location: '',
    tournamentDate: '',
    tournamentType: 'LOCAL',
    organizer: '',
    preparationNotes: '',
    postNotes: '',
  };
}

function createEmptyTournamentEntryForm(): TournamentEntryRequest {
  return {
    athleteId: '',
    ageCategory: undefined,
    weightCategory: undefined,
  };
}

interface LocalAppSession {
  username: string;
  workspaceName: string;
  members: ReturnType<typeof localAthletes>;
  lock(): Promise<void>;
  backup(): Promise<void>;
  backupControls: BackupControls;
  updateControls: LocalUpdateControls;
  passwordControls: PasswordControls;
  onPasswordSaved(username: string): void;
}

export function App({ local }: { local: LocalAppSession }) {
  const [preferences, setPreferences] = useState<WorkspacePreferences>(() => readWorkspacePreferences(local.username, local.workspaceName));
  const [view, setView] = useState<ViewKey>('athletes');
  const [previousView, setPreviousView] = useState<ViewKey>('athletes');
  const [documentScope,setDocumentScope] = useState<'all'|'legal'>('all');
  const [selectedAthleteId, setSelectedAthleteId] = useState<string | null>(null);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [selectedExamId, setSelectedExamId] = useState<string | null>(null);
  const [sidebarHidden, setSidebarHidden] = useState(() => {
    try { return window.localStorage.getItem('dojo-sidebar-hidden') === 'true'; }
    catch { return false; }
  });

  useEffect(() => { document.title = `${VIEW_LABELS[view]} · ${preferences.workspaceName}`; }, [view, preferences.workspaceName]);
  useEffect(() => { document.documentElement.dataset.theme = preferences.theme; }, [preferences.theme]);
  useEffect(() => {
    const username = local.username;
    if (!username) return;
    try { window.localStorage.setItem(`dojo-workspace:${username}`, JSON.stringify(preferences)); }
    catch { /* The current selection remains usable if device storage is unavailable. */ }
  }, [local.username, preferences]);
  useEffect(() => {
    try { window.localStorage.setItem('dojo-sidebar-hidden', String(sidebarHidden)); }
    catch { /* Keep the toggle usable if local storage is unavailable. */ }
  }, [sidebarHidden]);


  const openAthlete = (id: string) => {
    setSelectedAthleteId(id);
    setView('athletes');
  };

  const openTournament = (id: string) => {
    setSelectedTournamentId(id);
    setView('tournaments');
  };

  const username = local.username ?? '';
  const isAdmin = true;

  return (
    <div className={cn('shell', sidebarHidden && 'sidebar-hidden')}>
      <aside id="main-sidebar" className="sidebar" aria-label="Странично меню">
        <AppVersion controls={local.updateControls} />
        <div className={cn('sidebar-brand', preferences.workspaceName.length > 7 && 'is-long')}>
          <div className="brand-mark" aria-hidden="true">{preferences.workspacePhotoDataUrl ? <img src={preferences.workspacePhotoDataUrl} alt="" /> : '道'}</div>
          <h1 className="sidebar-title" title={preferences.workspaceName}>{preferences.workspaceName}<span>Управление на клуба</span></h1>
        </div>

        <nav className="nav-list" aria-label="Основна навигация">
          {(Object.keys(VIEW_LABELS) as ViewKey[]).filter(item => ['athletes', 'payments', 'documents', 'training', 'tournaments', 'exams', 'camps'].includes(item)).map((item) => (
            <button
              key={item}
              type="button"
              className={cn('nav-button', view === item && 'active')}
              aria-label={VIEW_LABELS[item]}
              title={sidebarHidden ? VIEW_LABELS[item] : undefined}
              aria-current={view === item ? 'page' : undefined}
              onClick={() => {
                if (item === 'athletes') setSelectedAthleteId(null);
                if (item === 'tournaments') setSelectedTournamentId(null);
                if (item === 'exams') setSelectedExamId(null);
                if (item === 'documents') setDocumentScope('all');
                setView(item);
              }}
            >
              <NavIcon view={item} /><span className="nav-label">{VIEW_LABELS[item]}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="account-menu-wrap">
            <button type="button" className="account" aria-label="Отвори настройките" title={sidebarHidden ? "Настройки на пространството" : undefined} aria-current={view === 'settings' ? 'page' : undefined} onClick={() => { if (view !== 'settings') { setPreviousView(view); setView('settings'); } }}>
              <span className="avatar">{preferences.photoDataUrl ? <img src={preferences.photoDataUrl} alt="" /> : (preferences.profileName || username).slice(0, 2).toUpperCase()}</span>
              <span className="account-details"><strong>{preferences.profileName || username}</strong><span className="muted">Работно пространство на треньора</span></span>
            </button>
          </div>
          <button
            type="button"
            className="secondary-button sidebar-signout"
            aria-label="Изход"
            title={sidebarHidden ? "Изход" : undefined}
            onClick={() => {
              void local.lock();
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 17l5-5-5-5m5 5H3"/><path d="M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6"/></svg>
            <span>Изход</span>
          </button>
        </div>
      </aside>

      <main className="content-area">
        <div className="workspace-bar">
          <div className="workspace-bar-left">
            <button type="button" className="sidebar-toggle" aria-label={sidebarHidden ? "Разгъни страничното меню" : "Свий страничното меню"} title={sidebarHidden ? "Разгъни страничното меню" : "Свий страничното меню"} aria-controls="main-sidebar" aria-expanded={!sidebarHidden} onClick={() => setSidebarHidden((hidden) => !hidden)}>
              <svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2" stroke="currentColor" strokeWidth="1.7"/><path d="M9 4v16" stroke="currentColor" strokeWidth="1.7"/></svg>
            </button>
            <span>Пространство <span aria-hidden="true">/</span> <strong>{VIEW_LABELS[view]}</strong></span>
          </div>
          <span className="workspace-date">{new Date().toLocaleDateString('bg-BG', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
        </div>
        {view === 'athletes' && (
          <AthletesView
            selectedAthleteId={selectedAthleteId}
            onSelectAthlete={setSelectedAthleteId}
            onOpenTournament={openTournament}
            local={local?.members}
          />
        )}
        {view === 'payments' && <PaymentsView onOpenAthlete={openAthlete} local={local?.members.payments} />}
        {view === 'tournaments' && (
          <TournamentsView
            selectedTournamentId={selectedTournamentId}
            local={local?.members}
            onSelectTournament={setSelectedTournamentId}
            onOpenAthlete={openAthlete}
          />
        )}
        {view === 'documents' && <DocumentsPage key={documentScope} initialScope={documentScope} onOpenAthlete={openAthlete} local={local?.members} />}
        {view === 'exams' && <ExamsPage local={local?.members} isAdmin={isAdmin} onOpenAthlete={openAthlete} selected={selectedExamId} onSelect={setSelectedExamId} />}
        {view === 'camps' && <CampsPage local={local?.members} isAdmin={isAdmin} onOpenAthlete={openAthlete} onOpenExam={id => {setSelectedExamId(id); setView('exams');}} />}
        {view === 'training' && <TrainingPage onOpenAthlete={openAthlete} local={local?.members} />}
        {view === 'settings' && <>
          <WorkspaceSettingsPage preferences={preferences} username={username} onChange={setPreferences} onBack={() => setView(previousView)} />
          <LocalSecurity controls={local.passwordControls} onSaved={local.onPasswordSaved} />
          {local && <LocalBackups controls={local.backupControls} onBackup={local.backup} />}
          {local && <LocalUpdates controls={local.updateControls} />}
        </>}
      </main>
    </div>
  );
}

function AthletesView({
  selectedAthleteId,
  onSelectAthlete,
  onOpenTournament,
  local,
}: {
  selectedAthleteId: string | null;
  onSelectAthlete: (id: string | null) => void;
  onOpenTournament: (id: string) => void;
  local?: ReturnType<typeof localAthletes>;
}) {
  const members = local ?? athletesApi;
  const memberDocuments = local?.documents ?? documentsApi;
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editForm, setEditForm] = useState<AthleteUpdateRequest | null>(null);
  const [guardianForm, setGuardianForm] = useState<GuardianForm | null>(null);
  const [memberTab, setMemberTab] = useState<'overview' | 'details' | 'payments' | 'tournaments' | 'documents'>('overview');
  const [search, setSearch] = useState('');
  const [memberPage, setMemberPage] = useState(1);
  const [memberPaymentsPage, setMemberPaymentsPage] = useState(1);
  const [memberDocumentsPage, setMemberDocumentsPage] = useState(1);
  const [memberTournamentsPage, setMemberTournamentsPage] = useState(1);
  const [memberTournamentYear, setMemberTournamentYear] = useState('');
  const [form, setForm] = useState<AthleteRegistrationRequest>(() => createEmptyAthleteForm());
  const [documentType, setDocumentType] = useState<DocumentType>('MEDICAL_CERTIFICATE');
  const [documentExpiresAt, setDocumentExpiresAt] = useState('');
  const [documentNote, setDocumentNote] = useState('');
  const [documentTitle,setDocumentTitle] = useState('');
  const [documentFile, setDocumentFile] = useState<File | null>(null);
  const [showDocumentForm, setShowDocumentForm] = useState(false);

  const athletesQuery = useQuery({ queryKey: ['athletes'], queryFn: members.getAll });
  const detailsQuery = useQuery({
    queryKey: ['athletes', selectedAthleteId],
    queryFn: () => members.getById(selectedAthleteId!),
    enabled: Boolean(selectedAthleteId),
  });
  const guardiansQuery = useQuery({
    queryKey: ['athletes', selectedAthleteId, 'guardians'],
    queryFn: () => members.getGuardians(selectedAthleteId!),
    enabled: Boolean(selectedAthleteId) && memberTab === 'details',
  });
  const paymentsQuery = useQuery({
    queryKey: ['athletes', selectedAthleteId, 'payments'],
    queryFn: () => members.getPayments(selectedAthleteId!),
    enabled: Boolean(selectedAthleteId) && memberTab === 'payments',
  });
  const documentsQuery = useQuery({
    queryKey: ['athletes', selectedAthleteId, 'documents'],
    queryFn: () => members.getDocuments(selectedAthleteId!),
    enabled: Boolean(selectedAthleteId) && memberTab === 'documents',
  });
  const tournamentsQuery = useQuery({
    queryKey: ['athletes', selectedAthleteId, 'tournaments'],
    queryFn: () => members.getTournaments(selectedAthleteId!),
    enabled: Boolean(selectedAthleteId) && memberTab === 'tournaments',
  });

  const createMutation = useMutation({
    mutationFn: () => members.create(form),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['athletes'] });
      setShowForm(false);
      setForm(createEmptyAthleteForm());
      onSelectAthlete(created.id);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (payload: AthleteUpdateRequest) => members.update(selectedAthleteId!, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(['athletes', selectedAthleteId], updated);
      void queryClient.invalidateQueries({ queryKey: ['athletes'] });
      setEditForm(null);
    },
  });

  const guardianMutation = useMutation({
    mutationFn: (payload: GuardianForm) => {
      if (!selectedAthleteId) throw new Error('Изберете член.');
      if (!payload.relation) throw new Error('Изберете връзка с члена.');
      const { id, revision, ...formFields } = payload;
      const fields: GuardianRequest = { ...formFields, relation: payload.relation };
      if (!id) return members.addGuardian(selectedAthleteId, fields);
      if (revision == null) throw new Error('Обновете данните на настойника и опитайте отново.');
      return members.updateGuardian(selectedAthleteId, id, { ...fields, revision });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['athletes', selectedAthleteId, 'guardians'] });
      setGuardianForm(null);
    },
  });

  const uploadDocumentMutation = useMutation({
    mutationFn: () => {
      if (!documentTitle.trim()) throw new Error("Въведете име на документа.");
      if (!selectedAthleteId || !documentFile) {
        throw new Error("Изберете файл за качване.");
      }
      return memberDocuments.upload({
        athleteId: selectedAthleteId,
        type: documentType,
        title: documentTitle,
        file: documentFile,
        expiresAt: documentExpiresAt || undefined,
        note: documentNote || undefined,
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['athletes', selectedAthleteId, 'documents'] });
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['athlete-photo', selectedAthleteId] });
      setDocumentType('MEDICAL_CERTIFICATE');
      setDocumentExpiresAt('');
      setDocumentNote('');
      setDocumentFile(null);
      setDocumentTitle('');
      setShowDocumentForm(false);
    },
  });

  const downloadDocumentMutation = useMutation({ mutationFn: memberDocuments.download });

  const deleteDocumentMutation = useMutation({
    mutationFn: async ({ id, revision }: { id: string; revision: number }) => { await memberDocuments.delete(id, revision); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['athletes', selectedAthleteId, 'documents'] });
      queryClient.invalidateQueries({ queryKey: ['documents'] });
      queryClient.invalidateQueries({ queryKey: ['athlete-photo', selectedAthleteId] });
    },
  });

  useEffect(() => {
    window.scrollTo(0, 0);
    setMemberTab('overview');
    setMemberPaymentsPage(1);
    setMemberDocumentsPage(1);
    setMemberTournamentsPage(1);
    setMemberTournamentYear('');
    setShowDocumentForm(false);
    setEditForm(null);
    setGuardianForm(null);
    setDocumentFile(null);
    setDocumentNote('');
    setDocumentExpiresAt('');
  }, [selectedAthleteId]);

  if (athletesQuery.isLoading) {
    return <LoadingState label="Зареждане на членовете…" />;
  }

  if (athletesQuery.error) {
    return <ErrorState message={getErrorMessage(athletesQuery.error)} />;
  }

  const athletes = athletesQuery.data ?? [];
  const filteredAthletes = athletes.filter((athlete) =>
    [athlete.firstName, athlete.middleName, athlete.lastName].filter(Boolean).join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  );
  const memberEntries = tournamentsQuery.data ?? [];
  const datedMemberTournamentYears = Array.from(new Set(memberEntries.map(entry => entry.tournamentDate?.slice(0, 4)).filter((year): year is string => Boolean(year)))).sort((a, b) => b.localeCompare(a));
  const memberTournamentYears = memberEntries.some(entry => !entry.tournamentDate) ? [...datedMemberTournamentYears, 'Без дата'] : datedMemberTournamentYears;
  const activeMemberTournamentYear = memberTournamentYears.includes(memberTournamentYear) ? memberTournamentYear : memberTournamentYears[0] || '';
  const memberYearEntries = memberEntries.filter(entry => activeMemberTournamentYear === 'Без дата' ? !entry.tournamentDate : entry.tournamentDate?.startsWith(activeMemberTournamentYear))
    .sort((a, b) => (b.tournamentDate ?? '').localeCompare(a.tournamentDate ?? ''));
  const minorBirthDate = new Date();
  minorBirthDate.setFullYear(minorBirthDate.getFullYear() - 18);
  const isMinorRegistration = Boolean(form.dateOfBirth && form.dateOfBirth > `${minorBirthDate.getFullYear()}-${String(minorBirthDate.getMonth() + 1).padStart(2, '0')}-${String(minorBirthDate.getDate()).padStart(2, '0')}`);
  const selected = detailsQuery.data;

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <p className="eyebrow">{selectedAthleteId ? "Профил на член" : "Списък на членовете"}</p>
          <h2>{selected ? [selected.firstName, selected.middleName, selected.lastName].filter(Boolean).join(' ') : selectedAthleteId ? "Профил на член" : "Членове"}</h2>
        </div>
        {selectedAthleteId ? <button className="secondary-button" type="button" onClick={() => onSelectAthlete(null)}>← Към членовете</button> : <button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => setShowForm(true)}>Добави член +</button>}
      </header>

      {showForm && !selectedAthleteId ? (
        <Modal title="Добави член" busy={createMutation.isPending} onClose={() => setShowForm(false)}>
        <form
          className="panel form-grid wide"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="field"><label className="field-label" htmlFor="field-1">Име</label><input id="field-1" className="input" value={form.firstName} onChange={(event) => setForm({ ...form, firstName: event.target.value })} required /></div>
          <div className="field"><label className="field-label" htmlFor="field-middle-name">Презиме</label><input id="field-middle-name" className="input" value={form.middleName ?? ''} onChange={(event) => setForm({ ...form, middleName: event.target.value })} /></div>
          <div className="field"><label className="field-label" htmlFor="field-2">Фамилия</label><input id="field-2" className="input" value={form.lastName} onChange={(event) => setForm({ ...form, lastName: event.target.value })} required /></div>
          <div className="field"><label className="field-label" htmlFor="field-3">Дата на раждане</label><input id="field-3" className="input" type="date" value={form.dateOfBirth} onChange={(event) => setForm({ ...form, dateOfBirth: event.target.value })} required /></div>
          <div className="field"><label className="field-label" htmlFor="field-personal-id">ЕГН</label><input id="field-personal-id" className="input" inputMode="numeric" maxLength={10} value={form.personalId ?? ''} onChange={(event) => setForm({ ...form, personalId: event.target.value })} /></div>
          <div className="field"><label className="field-label" htmlFor="field-4">Телефон</label><input id="field-4" className="input" value={form.phone ?? ''} onChange={(event) => setForm({ ...form, phone: event.target.value })} /></div>
          <div className="field"><label className="field-label" htmlFor="field-5">Имейл</label><input id="field-5" className="input" value={form.email ?? ''} onChange={(event) => setForm({ ...form, email: event.target.value })} /></div>
          <div className="field"><label className="field-label" htmlFor="field-6">Степен на колана</label>
            <Select id="field-6" className="input" value={form.beltRank} onChange={(event) => setForm({ ...form, beltRank: event.target.value as AthleteRegistrationRequest['beltRank'] })}>
              {Object.entries(beltRankDisplayName).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </Select>
            {form.beltRank && <div className="belt-selection-preview"><BeltBadge rank={form.beltRank} /></div>}
          </div>
          <div className="field"><label className="field-label" htmlFor="field-8">Дата на постъпване</label><input id="field-8" className="input" type="date" value={form.clubJoinDate ?? ''} onChange={(event) => setForm({ ...form, clubJoinDate: event.target.value })} /></div>
          <div className="field span-2"><label className="field-label" htmlFor="field-9">Адрес</label><input id="field-9" className="input" value={form.address ?? ''} onChange={(event) => setForm({ ...form, address: event.target.value })} /></div>
          <div className="field span-2"><label className="field-label" htmlFor="field-12">Бележки</label><textarea id="field-12" className="input textarea" value={form.generalNotes ?? ''} onChange={(event) => setForm({ ...form, generalNotes: event.target.value })} /></div>
          <div className="span-2 member-guardian-form">
            <div className="section-heading"><div><h4>Родители и настойници</h4><p className="muted">{isMinorRegistration ? 'Добавете поне един настойник за непълнолетен член.' : 'Добавете лице за контакт, ако е нужно.'}</p></div><button type="button" className="secondary-button small" onClick={() => setForm({ ...form, guardians: [...(form.guardians ?? []), { fullName: '', phone: '', email: '', primaryContact: !(form.guardians?.length) }] })}>Добави настойник +</button></div>
            {(form.guardians ?? []).map((guardian, index) => <div className="member-guardian-inputs widget-action-host" key={index}>
              <div className="field"><label className="field-label" htmlFor={`guardian-name-${index}`}>Трите имена</label><input id={`guardian-name-${index}`} className="input" required value={guardian.fullName} onChange={(event) => setForm({ ...form, guardians: form.guardians?.map((item, itemIndex) => itemIndex === index ? { ...item, fullName: event.target.value } : item) })} /></div>
              <div className="field"><label className="field-label" htmlFor={`guardian-relation-${index}`}>Връзка с члена</label><Select id={`guardian-relation-${index}`} className="input" required value={guardian.relation ?? ''} onChange={(event) => setForm({ ...form, guardians: form.guardians?.map((item, itemIndex) => itemIndex === index ? { ...item, relation: event.target.value as GuardianRelation } : item) })}><option value="" disabled>Изберете връзка</option>{GUARDIAN_RELATIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></div>
              <div className="field"><label className="field-label" htmlFor={`guardian-phone-${index}`}>Телефон</label><input id={`guardian-phone-${index}`} className="input" type="tel" value={guardian.phone ?? ''} onChange={(event) => setForm({ ...form, guardians: form.guardians?.map((item, itemIndex) => itemIndex === index ? { ...item, phone: event.target.value } : item) })} /></div>
              <div className="field"><label className="field-label" htmlFor={`guardian-email-${index}`}>Имейл</label><input id={`guardian-email-${index}`} className="input" type="email" value={guardian.email ?? ''} onChange={(event) => setForm({ ...form, guardians: form.guardians?.map((item, itemIndex) => itemIndex === index ? { ...item, email: event.target.value } : item) })} /></div>
              <label className="member-primary-contact"><input type="checkbox" checked={guardian.primaryContact} onChange={(event) => setForm({ ...form, guardians: form.guardians?.map((item, itemIndex) => ({ ...item, primaryContact: itemIndex === index ? event.target.checked : event.target.checked ? false : item.primaryContact })) })} /> Основен контакт</label>
              <WidgetActions label={guardian.fullName || 'Настойник ' + (index + 1)} onRemove={() => setForm({ ...form, guardians: form.guardians?.filter((_, itemIndex) => itemIndex !== index) })} />
            </div>)}
            {isMinorRegistration && !form.guardians?.length && <p className="field-hint" role="status">За непълнолетен член е нужен поне един настойник.</p>}
          </div>
          {createMutation.error ? <div className="error-banner span-2">{getErrorMessage(createMutation.error)}</div> : null}
          <div className="span-2"><button className="primary-button" type="submit" disabled={createMutation.isPending || (isMinorRegistration && !form.guardians?.length)}>{createMutation.isPending ? "Запазване…" : "Създай профил"}</button></div>
        </form>
        </Modal>
      ) : null}

      {editForm && selectedAthleteId && <Modal title="Редактирай данните на члена" busy={updateMutation.isPending} onClose={() => setEditForm(null)}>
        <form className="member-edit-form" onSubmit={(event) => { event.preventDefault(); updateMutation.mutate(editForm); }}>
          <div className="member-edit-grid">
            <div className="field"><label className="field-label" htmlFor="edit-first-name">Име</label><input id="edit-first-name" className="input" required value={editForm.firstName} onChange={(event) => setEditForm({ ...editForm, firstName: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-middle-name">Презиме</label><input id="edit-middle-name" className="input" value={editForm.middleName} onChange={(event) => setEditForm({ ...editForm, middleName: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-last-name">Фамилия</label><input id="edit-last-name" className="input" required value={editForm.lastName} onChange={(event) => setEditForm({ ...editForm, lastName: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-personal-id">ЕГН</label><input id="edit-personal-id" className="input" inputMode="numeric" maxLength={10} pattern="[0-9]{10}" title="ЕГН трябва да съдържа 10 цифри" value={editForm.personalId} onChange={(event) => setEditForm({ ...editForm, personalId: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-birth-date">Дата на раждане</label><input id="edit-birth-date" className="input" type="date" required value={editForm.dateOfBirth} onChange={(event) => setEditForm({ ...editForm, dateOfBirth: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-gender">Пол</label><Select id="edit-gender" className="input" value={editForm.gender} onChange={(event) => setEditForm({ ...editForm, gender: event.target.value })}><option value="">Не е посочен</option><option value="MALE">Мъж</option><option value="FEMALE">Жена</option></Select></div>
            <div className="field"><label className="field-label" htmlFor="edit-phone">Телефон</label><input id="edit-phone" className="input" type="tel" value={editForm.phone} onChange={(event) => setEditForm({ ...editForm, phone: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-email">Имейл</label><input id="edit-email" className="input" type="email" value={editForm.email} onChange={(event) => setEditForm({ ...editForm, email: event.target.value })} /></div>
            <div className="field member-edit-wide"><label className="field-label" htmlFor="edit-address">Адрес</label><input id="edit-address" className="input" value={editForm.address} onChange={(event) => setEditForm({ ...editForm, address: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-joined-date">Дата на постъпване</label><input id="edit-joined-date" className="input" type="date" value={editForm.clubJoinDate} onChange={(event) => setEditForm({ ...editForm, clubJoinDate: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-program-group">Тренировъчна група</label><Select id="edit-program-group" className="input" value={editForm.programGroup} onChange={(event) => setEditForm({ ...editForm, programGroup: event.target.value })}><option value="">Не е зададена</option><option value="SMALL_GROUP">Малка група</option><option value="BIG_GROUP">Голяма група</option></Select></div>
            <div className="field"><label className="field-label" htmlFor="edit-emergency-name">Контакт при спешен случай</label><input id="edit-emergency-name" className="input" value={editForm.emergencyContactName} onChange={(event) => setEditForm({ ...editForm, emergencyContactName: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="edit-emergency-phone">Телефон при спешен случай</label><input id="edit-emergency-phone" className="input" type="tel" value={editForm.emergencyContactPhone} onChange={(event) => setEditForm({ ...editForm, emergencyContactPhone: event.target.value })} /></div>
            <div className="field member-edit-wide"><label className="field-label" htmlFor="edit-notes">Бележки</label><textarea id="edit-notes" className="input textarea" value={editForm.generalNotes} onChange={(event) => setEditForm({ ...editForm, generalNotes: event.target.value })} /></div>
          </div>
          {updateMutation.error && <div className="error-banner" role="alert">{getErrorMessage(updateMutation.error)} <button type="button" className="text-button-inline" onClick={() => { void detailsQuery.refetch(); setEditForm(null); }}>Обнови профила</button></div>}
          <div className="member-edit-actions"><button type="button" className="secondary-button" onClick={() => setEditForm(null)}>Отказ</button><button type="submit" className="primary-button" disabled={updateMutation.isPending}>{updateMutation.isPending ? 'Запазване…' : 'Запази промените'}</button></div>
        </form>
      </Modal>}

      {guardianForm && selectedAthleteId && <Modal title={guardianForm.id ? 'Редактирай родител или настойник' : 'Добави родител или настойник'} busy={guardianMutation.isPending} onClose={() => setGuardianForm(null)}>
        <form className="member-edit-form" onSubmit={(event) => { event.preventDefault(); guardianMutation.mutate(guardianForm); }}>
          <div className="member-edit-grid">
            <div className="field member-edit-wide"><label className="field-label" htmlFor="guardian-edit-name">Трите имена</label><input id="guardian-edit-name" className="input" required value={guardianForm.fullName} onChange={(event) => setGuardianForm({ ...guardianForm, fullName: event.target.value })} /></div>
            <div className="field"><label className="field-label" htmlFor="guardian-edit-relation">Връзка с члена</label><Select id="guardian-edit-relation" className="input" required value={guardianForm.relation} onChange={(event) => setGuardianForm({ ...guardianForm, relation: event.target.value as GuardianRelation })}><option value="" disabled>Изберете връзка</option>{GUARDIAN_RELATIONS.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}</Select></div>
            <div className="field"><label className="field-label" htmlFor="guardian-edit-phone">Телефон</label><input id="guardian-edit-phone" className="input" type="tel" value={guardianForm.phone ?? ''} onChange={(event) => setGuardianForm({ ...guardianForm, phone: event.target.value })} /></div>
            <div className="field member-edit-wide"><label className="field-label" htmlFor="guardian-edit-email">Имейл</label><input id="guardian-edit-email" className="input" type="email" value={guardianForm.email ?? ''} onChange={(event) => setGuardianForm({ ...guardianForm, email: event.target.value })} /></div>
            <label className="member-primary-contact member-edit-wide"><input type="checkbox" checked={guardianForm.primaryContact} onChange={(event) => setGuardianForm({ ...guardianForm, primaryContact: event.target.checked })} /> Основен контакт</label>
          </div>
          {guardianMutation.error && <div className="error-banner" role="alert">{getErrorMessage(guardianMutation.error)} <button type="button" className="text-button-inline" onClick={() => { void guardiansQuery.refetch(); setGuardianForm(null); }}>Обнови настойниците</button></div>}
          <div className="member-edit-actions"><button type="button" className="secondary-button" onClick={() => setGuardianForm(null)}>Отказ</button><button type="submit" className="primary-button" disabled={guardianMutation.isPending}>{guardianMutation.isPending ? 'Запазване…' : 'Запази'}</button></div>
        </form>
      </Modal>}

      <div className="athletes-page-content">
        {!selectedAthleteId && <section className="panel">
          <div className="section-heading">
            <h3>Всички членове</h3>
          </div>
          <div className="field">
            <label className="field-label" htmlFor="athlete-search">Търсене</label>
            <input id="athlete-search" className="input" value={search} onChange={(event) => { setSearch(event.target.value); setMemberPage(1); }} placeholder="Търси по име" />
          </div>
          <div className="data-list roster-list">
            {!filteredAthletes.length && <div className="empty-card"><h3>{search ? "Няма съвпадащи членове" : "Все още няма членове"}</h3><p>{search ? "Опитайте с друго име." : "Създайте профил, за да започнете списъка."}</p><button className="secondary-button" type="button" onClick={() => { if (search) { setSearch(''); setMemberPage(1); } else setShowForm(true); }}>{search ? "Изчисти търсенето" : "Добави член"}</button></div>}
            {pageItems(filteredAthletes, memberPage).map((athlete) => (
              <button key={athlete.id} type="button" className={cn('select-row', selectedAthleteId === athlete.id && 'selected')} onClick={() => onSelectAthlete(athlete.id)}>
                <AthleteAvatar athlete={athlete} localPhotos={local?.photos}/><div className="athlete-row-name">
                  <strong>{athlete.firstName} {athlete.middleName && `${athlete.middleName} `}{athlete.lastName}</strong>
                  <p className="muted athlete-rank-line">{athlete.beltRank ? <BeltBadge rank={athlete.beltRank} compact /> : "Няма степен"}<span>· Възраст {athlete.age}</span></p>
                </div>
                <span className={`status-pill ${athlete.isActive ? 'active' : 'inactive'}`}>{athlete.isActive ? "Активен" : "Неактивен"}</span>
              </button>
            ))}
          </div>
          <Pagination total={filteredAthletes.length} page={memberPage} pageSize={PAGE_SIZE} onPageChange={setMemberPage} label="членовете" />
        </section>}

        {selectedAthleteId && <section className="panel athlete-profile-page">
          <div className="section-heading">
            <h3>Профил на члена</h3>
          </div>
          {!selectedAthleteId ? (
            <EmptyCard text="Изберете член, за да видите профила, документите и турнирите му." />
          ) : detailsQuery.isLoading ? (
            <LoadingState label="Зареждане на члена…" compact />
          ) : detailsQuery.error ? (
            <ErrorState message={getErrorMessage(detailsQuery.error)} compact />
          ) : selected ? (
            <div className="detail-stack">
              <AthletePhotoEditor key={selected.id} athlete={selected} localPhotos={local?.photos}/><div className="profile-block">
                <h4>{selected.firstName} {selected.middleName && `${selected.middleName} `}{selected.lastName}</h4>
                <p className="muted">{selected.email || selected.phone || "Няма основен контакт"}</p>
              </div>

              <nav className="tournament-tabs member-tabs" aria-label="Раздели на профила">
                {([
                  ['overview', 'Преглед'], ['details', 'Допълнителни детайли'],
                  ['payments', 'Плащания'], ['tournaments', 'Състезания'], ['documents', 'Документи'],
                ] as const).map(([key, label]) => (
                  <button key={key} type="button" className={cn('tournament-tab', memberTab === key && 'is-current')} aria-current={memberTab === key ? 'page' : undefined} onClick={() => setMemberTab(key)}>{label}</button>
                ))}
              </nav>

              {memberTab === 'overview' && <div className="mini-grid">
                <MiniMetric label="Рождена дата" value={formatDate(selected.dateOfBirth)} />
                <MiniMetric label="Колан" value={selected.beltRank ? <BeltBadge rank={selected.beltRank} /> : "Няма данни"} />
                <MiniMetric label="Възраст" value={String(selected.age)} />
                <MiniMetric label="Неплатени вноски" value={String(selected.totalPaymentsUnpaid)} />
              </div>}

              {memberTab === 'details' && <section className="detail-section">
                <div className="section-heading"><h4>Лични данни</h4><WidgetActions label="Лични данни" onEdit={() => { updateMutation.reset(); setEditForm(createMemberEditForm(selected)); }} /></div>
                <dl className="member-details-grid">
                  <div><dt>Пълно име</dt><dd>{selected.firstName} {selected.middleName && `${selected.middleName} `}{selected.lastName}{!selected.middleName && <small className="member-missing-detail">Презиме не е въведено</small>}</dd></div>
                  <div><dt>ЕГН</dt><dd>{selected.personalId || 'Не е въведено'}</dd></div>
                  <div><dt>Дата на раждане</dt><dd>{formatDate(selected.dateOfBirth)}</dd></div>
                  <div><dt>Пол</dt><dd>{selected.gender === 'MALE' ? 'Мъж' : selected.gender === 'FEMALE' ? 'Жена' : 'Не е посочен'}</dd></div>
                  <div><dt>Телефон</dt><dd>{selected.phone || 'Не е въведен'}</dd></div>
                  <div><dt>Имейл</dt><dd>{selected.email || 'Не е въведен'}</dd></div>
                  <div><dt>Адрес</dt><dd>{selected.address || 'Не е въведен'}</dd></div>
                  <div><dt>Дата на постъпване</dt><dd>{formatDate(selected.clubJoinDate)}</dd></div>
                  <div><dt>Тренировъчна група</dt><dd>{selected.programGroup === 'BIG_GROUP' ? 'Голяма група' : selected.programGroup === 'SMALL_GROUP' ? 'Малка група' : 'Не е зададена'}</dd></div>
                  <div><dt>Контакт при спешен случай</dt><dd>{selected.emergencyContactName || 'Не е въведен'}{selected.emergencyContactPhone && <span> · {selected.emergencyContactPhone}</span>}</dd></div>
                </dl>
                {selected.generalNotes && <div className="member-notes"><h4>Бележки</h4><p>{selected.generalNotes}</p></div>}
                <div className="section-heading"><h4>Родители и настойници</h4><button type="button" className="secondary-button small" aria-haspopup="dialog" onClick={() => { guardianMutation.reset(); setGuardianForm({ fullName: '', relation: '', phone: '', email: '', primaryContact: !guardiansQuery.data?.length }); }}>Добави +</button></div>
                {guardiansQuery.isLoading ? <LoadingState compact label="Зареждане на настойниците…" /> : guardiansQuery.error ? <ErrorState compact message={getErrorMessage(guardiansQuery.error)} /> : !guardiansQuery.data?.length ? <EmptyCard text="Няма добавени родители или настойници." /> : (
                  <ul className="member-guardian-list">{guardiansQuery.data.map((guardian) => <li key={guardian.id} className="member-guardian-card">
                    <div className="member-guardian-heading"><strong>{guardian.fullName}</strong>{guardian.primaryContact && <span className="soft-badge">Основен контакт</span>}<WidgetActions label={guardian.fullName} onEdit={() => { guardianMutation.reset(); setGuardianForm({ id: guardian.id, revision: guardian.revision, fullName: guardian.fullName, relation: guardian.relation ?? '', phone: guardian.phone ?? '', email: guardian.email ?? '', primaryContact: guardian.primaryContact }); }} /></div>
                    <p>{guardianRelationLabel(guardian.relation)}</p><p>{guardian.phone || 'Няма телефон'}{guardian.email && <span> · {guardian.email}</span>}</p>
                  </li>)}</ul>
                )}
              </section>}

              {memberTab === 'payments' && <div className="detail-section">
                {paymentsQuery.isLoading ? <LoadingState compact label="Зареждане на плащанията…"/> : null}
                {paymentsQuery.error ? <ErrorState compact message={getErrorMessage(paymentsQuery.error)}/> : null}
                <div className="section-heading">
                  <h4>Плащания</h4>
                </div>
                {!paymentsQuery.isLoading && !paymentsQuery.error && !paymentsQuery.data?.length ? <EmptyCard text="Този член все още няма плащания."/> : null}
                {pageItems(paymentsQuery.data ?? [], memberPaymentsPage).map((payment) => (
                  <div key={payment.id} className="list-row member-payment-row">
                    <strong>{formatMonth(payment.payMonth)}</strong>
                    <div className="member-payment-meta"><span>{payment.paid ? 'Платено' : 'Неплатено'}{payment.amount != null && ` · ${formatCurrency(payment.amount)}`}</span>{payment.paid && <small>{payment.paidAt ? `Отбелязано на ${formatDateTime(payment.paidAt)}` : 'Няма записана дата на плащане'}</small>}</div>
                  </div>
                ))}
                <Pagination total={paymentsQuery.data?.length ?? 0} page={memberPaymentsPage} pageSize={PAGE_SIZE} onPageChange={setMemberPaymentsPage} label="плащанията на члена" />
              </div>}

              {memberTab === 'documents' && <div className="detail-section">
                <div className="section-heading">
                  <h4>Документи</h4>
                  <button className="secondary-button" type="button" aria-haspopup="dialog" onClick={() => setShowDocumentForm(true)}>Добави документ +</button>
                </div>
                {showDocumentForm && <Modal title="Добави документ на член" busy={uploadDocumentMutation.isPending} onClose={() => setShowDocumentForm(false)}><form
                  className="form-grid wide compact-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    uploadDocumentMutation.mutate();
                  }}
                >
<div className="field"><label className="field-label" htmlFor="athlete-document-title">Име на документа</label><input id="athlete-document-title" className="input" required value={documentTitle} onChange={event=>setDocumentTitle(event.target.value)} placeholder="Годишно медицинско свидетелство"/></div>
                  <div className="field">
                    <label className="field-label" htmlFor="field-13">Вид</label>
                    <Select id="field-13" className="input" value={documentType} onChange={(event) => setDocumentType(event.target.value as DocumentType)}>
                      {DOCUMENT_TYPES.map((type) => <option key={type} value={type}>{documentTypeLabel[type]}</option>)}
                    </Select>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="field-14">Валиден до</label>
                    <input id="field-14" className="input" type="date" value={documentExpiresAt} onChange={(event) => setDocumentExpiresAt(event.target.value)} />
                  </div>
                  <div className="field span-2">
                    <label className="field-label" htmlFor="field-15">Файл</label>
                    <input id="field-15" className="input" type="file" onChange={(event) => setDocumentFile(event.target.files?.[0] ?? null)} />
                  </div>
                  <div className="field span-2">
                    <label className="field-label" htmlFor="field-16">Бележка</label>
                    <textarea id="field-16" className="input textarea compact-textarea" value={documentNote} onChange={(event) => setDocumentNote(event.target.value)} />
                  </div>
                  {uploadDocumentMutation.isSuccess ? <p className="success-message" role="status">Документът е качен.</p> : null}
                  {uploadDocumentMutation.error ? <div className="error-banner span-2">{getErrorMessage(uploadDocumentMutation.error)}</div> : null}
                  <div className="span-2">
                    <button className="primary-button" type="submit" disabled={uploadDocumentMutation.isPending}>
                      {uploadDocumentMutation.isPending ? "Качване…" : "Качи документ"}
                    </button>
                  </div>
                </form></Modal>}
                {uploadDocumentMutation.isSuccess && !showDocumentForm ? <p className="success-message" role="status">Документът е качен.</p> : null}
                {documentsQuery.isLoading ? <LoadingState compact label="Зареждане на документите…"/> : null}
                {documentsQuery.error ? <ErrorState compact message={getErrorMessage(documentsQuery.error)}/> : null}
                {downloadDocumentMutation.error ? <ErrorState compact message={getErrorMessage(downloadDocumentMutation.error)} /> : null}
                {deleteDocumentMutation.error ? <ErrorState compact message={getErrorMessage(deleteDocumentMutation.error)} /> : null}
                {!documentsQuery.isLoading && !documentsQuery.error && (documentsQuery.data ?? []).length === 0 ? (
                  <EmptyCard text="За този член няма качени документи." />
                ) : (
                  pageItems(documentsQuery.data ?? [], memberDocumentsPage).map((document) => (
                    <div key={document.id} className="list-row action-row widget-action-host">
                      <div>
                        <strong>{document.title || document.fileName}</strong>
                        <p className="muted">{documentTypeLabel[document.documentType]} • {document.expiresAt ? formatDate(document.expiresAt) : "Без срок"}</p>
                      </div>
                      <div className="row-actions">
                        <button className="secondary-button small" type="button" disabled={downloadDocumentMutation.isPending} onClick={() => downloadDocumentMutation.mutate(document)}>Изтегли</button>
                        <WidgetActions label={document.title || document.fileName} removeLabel="Архивирай" busy={deleteDocumentMutation.isPending} onRemove={() => deleteDocumentMutation.mutateAsync(document)} />
                      </div>
                    </div>
                  ))
                )}
                <Pagination total={documentsQuery.data?.length ?? 0} page={memberDocumentsPage} pageSize={PAGE_SIZE} onPageChange={setMemberDocumentsPage} label="документите на члена" />
              </div>}

              {memberTab === 'tournaments' && <div className="detail-section">
                <div className="section-heading">
                  <h4>Състезания{activeMemberTournamentYear && activeMemberTournamentYear !== 'Без дата' ? ` · ${activeMemberTournamentYear} г.` : ''}</h4>
                  {memberTournamentYears.length > 0 && <div className="field compact-field member-year-filter"><label className="field-label" htmlFor="member-tournament-year">Година</label><Select id="member-tournament-year" className="input compact-input" value={activeMemberTournamentYear} onChange={(event) => { setMemberTournamentYear(event.target.value); setMemberTournamentsPage(1); }}>{memberTournamentYears.map(year => <option key={year} value={year}>{year}</option>)}</Select></div>}
                </div>
                {tournamentsQuery.isLoading ? <LoadingState compact label="Зареждане на турнирите…"/> : null}
                {tournamentsQuery.error ? <ErrorState compact message={getErrorMessage(tournamentsQuery.error)}/> : null}
                {!tournamentsQuery.isLoading && !tournamentsQuery.error && memberEntries.length === 0 ? (
                  <EmptyCard text="Членът все още няма участия в турнири." />
                ) : !tournamentsQuery.isLoading && !tournamentsQuery.error && memberYearEntries.length === 0 ? (
                  <EmptyCard text="Няма участия за избраната година." />
                ) : (
                  pageItems(memberYearEntries, memberTournamentsPage).map((entry) => (
                    <button key={entry.id} type="button" className="list-row list-row-button" onClick={() => onOpenTournament(entry.tournamentId)}>
                      <div>
                        <strong>{entry.tournamentName}</strong>
                        <p className="muted">{formatDate(entry.tournamentDate)} · {(entry.ageCategory && (ageCategoryLabel[entry.ageCategory] ?? entry.ageCategory)) || "Без възрастова категория"} • {(entry.weightCategory && (weightCategoryLabel[entry.weightCategory] ?? entry.weightCategory)) || "Без теглова категория"}</p>
                      </div>
                      <span className="soft-badge">{entry.placement ? formatPlacement(entry.placement) : (entry.attended ? "Участвал" : "Планиран")}</span>
                    </button>
                  ))
                )}
                <Pagination total={memberYearEntries.length} page={memberTournamentsPage} pageSize={PAGE_SIZE} onPageChange={setMemberTournamentsPage} label="състезанията на члена" />
              </div>}
            </div>
          ) : null}
        </section>}
      </div>
    </section>
  );
}

function PaymentsView({ onOpenAthlete, local }: { onOpenAthlete: (id: string) => void; local?: ReturnType<typeof localAthletes>['payments'] }) {
  const paymentsSource = local ?? paymentsApi;
  const queryClient = useQueryClient();
  const [monthOffset, setMonthOffset] = useState(0);
  const [unpaidPage, setUnpaidPage] = useState(1);
  const [paidPage, setPaidPage] = useState(1);
  const baseDate = useMemo(() => new Date(new Date().getFullYear(), new Date().getMonth() + monthOffset, 1), [monthOffset]);
  const month = getMonthKey(baseDate);

  useEffect(() => { setUnpaidPage(1); setPaidPage(1); }, [month]);

  const paymentsQuery = useQuery({ queryKey: ['payments', month], queryFn: () => paymentsSource.getByMonth(month) });
  const markMutation = useMutation({
    mutationFn: (payload: { payment: PaymentResponse; paid: boolean }) =>
      paymentsSource.mark({
        athleteId: payload.payment.athleteId,
        payMonth: payload.payment.payMonth,
        amount: payload.payment.amount,
        note: payload.payment.note,
        paid: payload.paid,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments', month] });
      queryClient.invalidateQueries({ queryKey: ['athletes'] });
    },
  });
  const generateMutation = useMutation({
    mutationFn: async () => { await paymentsSource.generate(month); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['payments', month] });
      queryClient.invalidateQueries({ queryKey: ['athletes'] });
    },
  });

  if (paymentsQuery.isLoading) {
    return <LoadingState label="Зареждане на плащанията…" />;
  }

  if (paymentsQuery.error) {
    return <ErrorState message={getErrorMessage(paymentsQuery.error)} />;
  }

  const payments = paymentsQuery.data ?? [];
  const unpaid = payments.filter((item) => !item.paid);
  const paid = payments.filter((item) => item.paid);
  const percent = payments.length === 0 ? 0 : Math.round((paid.length / payments.length) * 100);

  return (
    <section className="page-stack">
      <header className="page-header">
        <div>
          <p className="eyebrow">Събиране на вноски</p>
          <h2>{formatMonth(month)}</h2>
        </div>
        <div className="row-actions">
          <button className="secondary-button" type="button" onClick={() => setMonthOffset((value) => value - 1)}>Предишен</button>
          <button className="secondary-button" type="button" onClick={() => setMonthOffset((value) => value + 1)}>Следващ</button>
          <button className="primary-button" type="button" onClick={() => generateMutation.mutate()} disabled={generateMutation.isPending}>
            {generateMutation.isPending ? "Генериране…" : "Генерирай месеца"}
          </button>
        </div>
      </header>

      {generateMutation.error ? <ErrorState compact message={getErrorMessage(generateMutation.error)} /> : null}
      {markMutation.error ? <ErrorState compact message={getErrorMessage(markMutation.error)} /> : null}
      <section className="panel">
        <div className="section-heading">
          <h3>Напредък на плащанията</h3>
          <span className="soft-badge">Платени: {paid.length} / Общо: {payments.length}</span>
        </div>
        <div className="progress-rail"><div className="progress-fill" style={{ width: `${percent}%` }} /></div>
      </section>

      <div className="split-layout">
        <section className="panel">
          <div className="section-heading"><h3>Неплатено</h3></div>
          <div className="data-list">
            {unpaid.length === 0 ? <EmptyCard text="Няма неплатени вноски за този месец." /> : pageItems(unpaid, unpaidPage).map((payment) => (
              <div key={payment.id} className="list-row action-row">
                <button type="button" className="text-button-block" onClick={() => onOpenAthlete(payment.athleteId)}>
                  <strong>{payment.athleteFullName}</strong>
                  <p className="muted">{payment.amount == null ? formatMonth(payment.payMonth) : formatCurrency(payment.amount)}</p>
                </button>
                <button className="primary-button small" type="button" disabled={markMutation.isPending} onClick={() => markMutation.mutate({ payment, paid: true })}>
                  Отбележи като платено
                </button>
              </div>
            ))}
            <Pagination total={unpaid.length} page={unpaidPage} pageSize={PAGE_SIZE} onPageChange={setUnpaidPage} label="неплатените вноски" />
          </div>
        </section>

        <section className="panel">
          <div className="section-heading"><h3>Платено</h3></div>
          <div className="data-list">
            {paid.length === 0 ? <EmptyCard text="Все още няма платени вноски." /> : pageItems(paid, paidPage).map((payment) => (
              <div key={payment.id} className="list-row action-row">
                <button type="button" className="text-button-block" onClick={() => onOpenAthlete(payment.athleteId)}>
                  <strong>{payment.athleteFullName}</strong>
                  <p className="muted">{payment.amount == null ? formatMonth(payment.payMonth) : formatCurrency(payment.amount)} • {formatDateTime(payment.paidAt)}</p>
                </button>
                <button className="secondary-button small" type="button" disabled={markMutation.isPending} onClick={() => markMutation.mutate({ payment, paid: false })}>
                  Отмени
                </button>
              </div>
            ))}
            <Pagination total={paid.length} page={paidPage} pageSize={PAGE_SIZE} onPageChange={setPaidPage} label="платените вноски" />
          </div>
        </section>
      </div>
    </section>
  );
}

function TournamentsView({
  selectedTournamentId,
  onSelectTournament,
  onOpenAthlete,
  local,
}: {
  selectedTournamentId: string | null;
  onSelectTournament: (id: string | null) => void;
  onOpenAthlete: (id: string) => void;
  local?: ReturnType<typeof localAthletes>;
}) {
  const source = local?.tournaments ?? tournamentsApi;
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [showEntryForm, setShowEntryForm] = useState(false);
  const [tournamentTab, setTournamentTab] = useState<'athletes' | 'photos' | 'transport' | 'documents'>('athletes');
  const [search, setSearch] = useState('');
  const [dateFilter, setDateFilter] = useState<'all' | 'upcoming' | 'past'>('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [dateOrder, setDateOrder] = useState<'asc' | 'desc'>('desc');
  const [directoryView, setDirectoryView] = useState<'grid' | 'list'>('list');
  const [directoryPage, setDirectoryPage] = useState(1);
  const [entryPage, setEntryPage] = useState(1);
  const [editingEntryId, setEditingEntryId] = useState<string | null>(null);
  const [entryDraft, setEntryDraft] = useState<{
    attended: boolean;
    placement: string;
    ageCategory: AgeCategory | '';
    weightCategory: WeightCategory | '';
  }>({ attended: false, placement: '', ageCategory: '', weightCategory: '' });
  const [form, setForm] = useState<TournamentRequest>(() => createEmptyTournamentForm());
  const [entryForm, setEntryForm] = useState<TournamentEntryRequest>(() => createEmptyTournamentEntryForm());

  useEffect(() => { setTournamentTab('athletes'); setEntryPage(1); }, [selectedTournamentId]);

  const tournamentsQuery = useQuery({ queryKey: ['tournaments'], queryFn: source.getAll });
  const tournamentQuery = useQuery({
    queryKey: ['tournaments', selectedTournamentId],
    queryFn: () => source.getById(selectedTournamentId!),
    enabled: Boolean(selectedTournamentId),
  });
  const entriesQuery = useQuery({
    queryKey: ['tournaments', selectedTournamentId, 'entries'],
    queryFn: () => source.getEntries(selectedTournamentId!),
    enabled: Boolean(selectedTournamentId),
  });
  const athletesQuery = useQuery({ queryKey: ['athletes'], queryFn: local?.getAll ?? athletesApi.getAll });

  const createMutation = useMutation({
    mutationFn: () => source.create(form),
    onSuccess: (created) => {
      queryClient.invalidateQueries({ queryKey: ['tournaments'] });
      queryClient.invalidateQueries({ queryKey: ['tournaments', 'upcoming'] });
      setForm(createEmptyTournamentForm());
      setShowForm(false);
      onSelectTournament(created.id);
    },
  });

  const addEntryMutation = useMutation({
    mutationFn: () => {
      if (!selectedTournamentId || !entryForm.athleteId) {
        throw new Error("Изберете член, преди да добавите участие.");
      }
      return source.addEntry(selectedTournamentId, entryForm);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tournaments', selectedTournamentId, 'entries'] });
      queryClient.invalidateQueries({ queryKey: ['tournaments', selectedTournamentId] });
      if (local) { void queryClient.invalidateQueries({ queryKey: ['athletes'] }); void queryClient.invalidateQueries({ queryKey: ['tournaments'] }); }
      setEntryForm(createEmptyTournamentEntryForm());
      setShowEntryForm(false);
    },
  });

  const updateEntryMutation = useMutation({
    mutationFn: ({ entryId, payload }: { entryId: string; payload: TournamentEntryUpdateRequest }) =>
      source.updateEntry(selectedTournamentId!, entryId, local ? { ...payload, revision: entriesQuery.data?.find(entry => entry.id === entryId)?.revision } : payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tournaments', selectedTournamentId, 'entries'] });
      queryClient.invalidateQueries({ queryKey: ['tournaments', selectedTournamentId] });
      if (local) { void queryClient.invalidateQueries({ queryKey: ['athletes'] }); void queryClient.invalidateQueries({ queryKey: ['tournaments'] }); }
      setEditingEntryId(null);
    },
  });

  const removeEntryMutation = useMutation({
    mutationFn: async (entryId: string) => { await source.removeEntry(selectedTournamentId!, entryId); },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tournaments', selectedTournamentId, 'entries'] });
      queryClient.invalidateQueries({ queryKey: ['tournaments', selectedTournamentId] });
      if (local) { void queryClient.invalidateQueries({ queryKey: ['athletes'] }); void queryClient.invalidateQueries({ queryKey: ['tournaments'] }); }
      setEditingEntryId(null);
    },
  });

  if (tournamentsQuery.isLoading) {
    return <LoadingState label="Зареждане на турнирите…" />;
  }

  if (tournamentsQuery.error) {
    return <ErrorState message={getErrorMessage(tournamentsQuery.error)} />;
  }

  const today = new Date().setHours(0, 0, 0, 0);
  const tournaments = tournamentsQuery.data ?? [];
  const selectedTournament = tournamentQuery.data;
  const entries = entriesQuery.data ?? [];
  const athletes = athletesQuery.data ?? [];
  const searchTerm = search.trim().toLowerCase();
  const filteredTournaments = tournaments.filter((tournament) => {
    const matchesPeriod = dateFilter === 'all'
      || dateFilter === 'upcoming' && new Date(tournament.tournamentDate).getTime() >= today
      || dateFilter === 'past' && new Date(tournament.tournamentDate).getTime() < today;
    const matchesDateRange = (!dateFrom || tournament.tournamentDate >= dateFrom)
      && (!dateTo || tournament.tournamentDate <= dateTo);
    const matchesSearch = !searchTerm || [tournament.name, tournament.location, tournament.organizer]
      .some((value) => value?.toLowerCase().includes(searchTerm));
    return matchesPeriod && matchesDateRange && matchesSearch;
  }).sort((a, b) => dateOrder === 'asc'
    ? a.tournamentDate.localeCompare(b.tournamentDate)
    : b.tournamentDate.localeCompare(a.tournamentDate));
  const editingEntry = entries.find((entry) => entry.id === editingEntryId);
  const competitionIsOver = Boolean(selectedTournament && new Date(selectedTournament.tournamentDate).getTime() < today);

  const openEntryEditor = (entry: (typeof entries)[number]) => {
    updateEntryMutation.reset();
    removeEntryMutation.reset();
    setEntryDraft({
      attended: entry.attended,
      placement: entry.placement ?? '',
      ageCategory: entry.ageCategory ?? '',
      weightCategory: entry.weightCategory ?? '',
    });
    setEditingEntryId(entry.id);
  };

  return (
    <section className="page-stack">
      {selectedTournamentId ? (
        <>
          <button type="button" className="secondary-button back-button" onClick={() => {setTournamentTab('athletes'); onSelectTournament(null);}}>← Всички турнири</button>
          <header className="page-header">
            <div>
              <p className="eyebrow">Състезателно пространство</p>
              <h2>Данни за турнира</h2>
            </div>
          </header>
        </>
      ) : (
        <header className="page-header">
          <div>
            <p className="eyebrow">Състезателен календар</p>
            <h2>Турнири</h2>
            <p className="page-description">Намерете състезание, прегледайте участниците или създайте нов турнир.</p>
          </div>
          <button className="primary-button" type="button" aria-haspopup="dialog" onClick={() => setShowForm(true)}>
            Създай турнир +
          </button>
        </header>
      )}

      {showForm ? (
        <Modal title="Създай турнир" busy={createMutation.isPending} onClose={() => setShowForm(false)}>
        <form
          className="panel form-grid wide"
          onSubmit={(event) => {
            event.preventDefault();
            createMutation.mutate();
          }}
        >
          <div className="field"><label className="field-label" htmlFor="field-17">Име</label><input id="field-17" className="input" value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></div>
          <div className="field"><label className="field-label" htmlFor="field-18">Място</label><input id="field-18" className="input" value={form.location ?? ''} onChange={(event) => setForm({ ...form, location: event.target.value })} /></div>
          <div className="field"><label className="field-label" htmlFor="field-19">Дата</label><input id="field-19" className="input" type="date" value={form.tournamentDate} onChange={(event) => setForm({ ...form, tournamentDate: event.target.value })} required /></div>
          <div className="field">
            <label className="field-label" htmlFor="field-20">Вид</label>
            <Select id="field-20" className="input" value={form.tournamentType} onChange={(event) => setForm({ ...form, tournamentType: event.target.value as TournamentType })}>
              {(['LOCAL', 'REGIONAL', 'NATIONAL', 'INTERNATIONAL', 'WORLD'] as TournamentType[]).map((type) => (
                <option key={type} value={type}>{tournamentTypeLabel[type]}</option>
              ))}
            </Select>
          </div>
          <div className="field"><label className="field-label" htmlFor="field-21">Организатор</label><input id="field-21" className="input" value={form.organizer ?? ''} onChange={(event) => setForm({ ...form, organizer: event.target.value })} /></div>
          <div className="field span-2"><label className="field-label" htmlFor="field-22">Бележки за подготовката</label><textarea id="field-22" className="input textarea" value={form.preparationNotes ?? ''} onChange={(event) => setForm({ ...form, preparationNotes: event.target.value })} /></div>
          <div className="field span-2"><label className="field-label" htmlFor="field-23">Бележки след турнира</label><textarea id="field-23" className="input textarea" value={form.postNotes ?? ''} onChange={(event) => setForm({ ...form, postNotes: event.target.value })} /></div>
          {createMutation.error ? <div className="error-banner span-2">{getErrorMessage(createMutation.error)}</div> : null}
          <div className="span-2"><button className="primary-button" type="submit" disabled={createMutation.isPending}>{createMutation.isPending ? "Запазване…" : "Създай турнир"}</button></div>
        </form>
        </Modal>
      ) : null}

      {!selectedTournamentId ? (
        <>
          <div className="tournament-toolbar">
            <div className="field tournament-search">
              <label className="field-label" htmlFor="tournament-search">Търси турнири</label>
              <input
                id="tournament-search"
                className="input"
                type="search"
                value={search}
                onChange={(event) => { setSearch(event.target.value); setDirectoryPage(1); }}
                placeholder="Име, място или организатор"
              />
            </div>
            <div className="tournament-filter-bar">
              <div className="field compact-field">
                <label className="field-label" htmlFor="tournament-period">Период</label>
                <Select id="tournament-period" className="input compact-input" value={dateFilter} onChange={(event) => { setDateFilter(event.target.value as typeof dateFilter); setDirectoryPage(1); }}>
                  <option value="all">Всички дати</option>
                  <option value="upcoming">Предстоящ</option>
                  <option value="past">Минал</option>
                </Select>
              </div>
              <div className="field compact-field">
                <label className="field-label" htmlFor="tournament-date-from">От</label>
                <input id="tournament-date-from" className="input compact-input" type="date" max={dateTo || undefined} value={dateFrom} onChange={(event) => { setDateFrom(event.target.value); setDirectoryPage(1); }} />
              </div>
              <div className="field compact-field">
                <label className="field-label" htmlFor="tournament-date-to">До</label>
                <input id="tournament-date-to" className="input compact-input" type="date" min={dateFrom || undefined} value={dateTo} onChange={(event) => { setDateTo(event.target.value); setDirectoryPage(1); }} />
              </div>
              <div className="field compact-field compact-menu-field">
                <label className="field-label" htmlFor="tournament-order">Подредба</label>
                <Select id="tournament-order" className="input compact-input" value={dateOrder} onChange={(event) => { setDateOrder(event.target.value as typeof dateOrder); setDirectoryPage(1); }}>
                  <option value="desc">Най-нови</option>
                  <option value="asc">Най-стари</option>
                </Select>
              </div>
              <div className="field compact-field compact-menu-field">
                <label className="field-label" htmlFor="tournament-view">Изглед</label>
                <Select id="tournament-view" className="input compact-input" value={directoryView} onChange={(event) => setDirectoryView(event.target.value as typeof directoryView)}>
                  <option value="grid">Мрежа</option>
                  <option value="list">Списък</option>
                </Select>
              </div>
            </div>
          </div>

          <section className="tournament-directory" aria-label="Списък с турнири">
            {filteredTournaments.length ? (
              <div className={cn('tournament-directory-grid', directoryView === 'list' && 'is-list')}>
                {pageItems(filteredTournaments, directoryPage).map((tournament) => {
                  const isPast = new Date(tournament.tournamentDate).getTime() < today;
                  return (
                    <button key={tournament.id} type="button" className={cn('tournament-card', 'tournament-button', 'tournament-directory-card', directoryView === 'list' && 'is-list')} onClick={() => onSelectTournament(tournament.id)}>
                      <div className="card-topline">
                        <strong>{tournament.name}</strong>
                        {!isPast ? <span className="status-pill active">Предстоящ</span> : null}
                      </div>
                      <p className="muted">{tournament.location || "Мястото не е уточнено"}</p>
                      <div className="tournament-card-footer">
                        <span>{formatDate(tournament.tournamentDate)}</span>
                        <span>{formatDaysUntil(tournament.tournamentDate)}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="empty-card">
                <h3>Няма съвпадащи турнири</h3>
                <p>Опитайте с друго име или покажете всички дати.</p>
                <button type="button" className="secondary-button" onClick={() => { setSearch(''); setDateFilter('all'); setDateFrom(''); setDateTo(''); setDirectoryPage(1); }}>Изчисти филтрите</button>
              </div>
            )}
            <Pagination total={filteredTournaments.length} page={directoryPage} pageSize={PAGE_SIZE} onPageChange={setDirectoryPage} label="турнирите" />
          </section>
        </>
      ) : (
        <section className="panel tournament-detail-page">
          {tournamentQuery.isLoading || (tournamentTab === 'athletes' && entriesQuery.isLoading) ? (
            <LoadingState label="Зареждане на турнира…" compact />
          ) : tournamentQuery.error || (tournamentTab === 'athletes' && entriesQuery.error) ? (
            <ErrorState message={getErrorMessage(tournamentQuery.error ?? entriesQuery.error)} compact />
          ) : selectedTournament ? (
            <div className="detail-stack">
              <div className="profile-block">
                <h4>{selectedTournament.name}</h4>
                <p className="muted">{selectedTournament.location || "Мястото не е уточнено"} • {formatDate(selectedTournament.tournamentDate)}</p>
              </div>

              <nav className="tournament-tabs" aria-label="Раздели на турнира">
                <button type="button" className={cn('tournament-tab', tournamentTab === 'athletes' && 'is-current')} aria-current={tournamentTab === 'athletes' ? 'page' : undefined} onClick={() => setTournamentTab('athletes')}>Участници</button>
                <button type="button" className={cn('tournament-tab', tournamentTab === 'photos' && 'is-current')} aria-current={tournamentTab === 'photos' ? 'page' : undefined} onClick={() => setTournamentTab('photos')}>Снимки</button>
                <button type="button" className={cn('tournament-tab', tournamentTab === 'transport' && 'is-current')} aria-current={tournamentTab === 'transport' ? 'page' : undefined} onClick={() => setTournamentTab('transport')}>Транспорт</button>
                <button type="button" className={cn('tournament-tab', tournamentTab === 'documents' && 'is-current')} aria-current={tournamentTab === 'documents' ? 'page' : undefined} onClick={() => setTournamentTab('documents')}>Документи</button>
              </nav>

              {tournamentTab === 'photos' ? <TournamentPhotos key={selectedTournamentId} tournamentId={selectedTournamentId} source={local?.tournamentPhotos} />
                : tournamentTab === 'transport' ? <EventTransport key={selectedTournamentId} scope="tournaments" eventId={selectedTournamentId} isAdmin={true} planning={local?.eventPlanning} membersApi={local} />
                : tournamentTab === 'documents' ? <EventDocuments filesApi={local?.documents} key={selectedTournamentId} scope="tournaments" eventId={selectedTournamentId} isAdmin={true} planning={local?.eventPlanning} membersApi={local} /> : <>
              <div className="mini-grid">
                <MiniMetric label="Вид" value={tournamentTypeLabel[selectedTournament.tournamentType]} />
                <MiniMetric label="Участия" value={String(selectedTournament.totalEntries)} />
                <MiniMetric label="Участвали" value={String(selectedTournament.attendedCount)} />
                <MiniMetric label="Организатор" value={selectedTournament.organizer || "Няма данни"} />
              </div>

              <div className="detail-section">
                <div className="section-heading">
                  <div>
                    <h4>Участници в турнира</h4>
                    <p className="section-note">{competitionIsOver ? "Отбележете присъствието и крайните резултати." : "Планирайте участниците и състезателните категории."}</p>
                  </div>
                  {competitionIsOver ? (
                    <span className="soft-badge">Режим резултати</span>
                  ) : (
                    <button type="button" className="secondary-button" aria-haspopup="dialog" onClick={() => setShowEntryForm(true)}>Добави участник +</button>
                  )}
                </div>
                {showEntryForm && !competitionIsOver && <Modal title="Добави участник в турнира" busy={addEntryMutation.isPending} onClose={() => setShowEntryForm(false)}>
                <form
                  className="form-grid wide compact-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    addEntryMutation.mutate();
                  }}
                >
                  <div className="field span-2">
                    <label className="field-label" htmlFor="field-24">Член</label>
                    <Select id="field-24" className="input" value={entryForm.athleteId} onChange={(event) => setEntryForm({ ...entryForm, athleteId: event.target.value })}>
                      <option value="">Изберете член</option>
                      {athletes.map((athlete) => (
                        <option key={athlete.id} value={athlete.id}>{[athlete.firstName,athlete.middleName,athlete.lastName].filter(Boolean).join(' ')}</option>
                      ))}
                    </Select>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="field-25">Възрастова категория</label>
                    <Select id="field-25" className="input" value={entryForm.ageCategory ?? ''} onChange={(event) => setEntryForm({ ...entryForm, ageCategory: (event.target.value || undefined) as AgeCategory | undefined })}>
                      <option value="">Няма</option>
                      {AGE_CATEGORIES.map((value) => <option key={value} value={value}>{ageCategoryLabel[value]}</option>)}
                    </Select>
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="field-26">Теглова категория</label>
                    <Select id="field-26" className="input" value={entryForm.weightCategory ?? ''} onChange={(event) => setEntryForm({ ...entryForm, weightCategory: (event.target.value || undefined) as WeightCategory | undefined })}>
                      <option value="">Няма</option>
                      {WEIGHT_CATEGORIES.map((value) => <option key={value} value={value}>{weightCategoryLabel[value]}</option>)}
                    </Select>
                  </div>
                  {addEntryMutation.error ? <div className="error-banner span-2">{getErrorMessage(addEntryMutation.error)}</div> : null}
                  <div className="span-2"><button className="primary-button" type="submit" disabled={addEntryMutation.isPending}>{addEntryMutation.isPending ? "Добавяне…" : "Добави участие"}</button></div>
                </form>
                </Modal>}
              </div>

              <div className="detail-section">
                <div className="section-heading">
                  <h4>Участия</h4>
                </div>
                {entries.length === 0 ? (
                  <EmptyCard text="Все още няма записани участници." />
                ) : (
                  pageItems(entries, entryPage).map((entry) => (
                    <div key={entry.id} className="entry-row widget-action-host">
                      <div className="entry-row-main">
                        <button type="button" className="text-button-inline entry-athlete-name" onClick={() => onOpenAthlete(entry.athleteId)}>
                          <strong>{entry.athleteFullName}</strong>
                        </button>
                        <p className="muted">{(entry.ageCategory && (ageCategoryLabel[entry.ageCategory] ?? entry.ageCategory)) || "Без възрастова категория"} · {(entry.weightCategory && (weightCategoryLabel[entry.weightCategory] ?? entry.weightCategory)) || "Без теглова категория"}</p>
                      </div>
                      <div className="entry-row-meta">
                        {competitionIsOver ? (
                          <>
                            <span className="placement-label">{formatPlacement(entry.placement)}</span>
                            <span className={`status-pill ${entry.attended ? 'active' : 'warning'}`}>{entry.attended ? "Участвал" : "Отсъствал"}</span>
                          </>
                        ) : (
                          <span className="soft-badge">Записан</span>
                        )}
                        <WidgetActions label={entry.athleteFullName} busy={updateEntryMutation.isPending || removeEntryMutation.isPending}
                          onEdit={() => openEntryEditor(entry)} onRemove={!competitionIsOver ? () => removeEntryMutation.mutateAsync(entry.id) : undefined}
                          description={'Да се премахне ли участието на ' + entry.athleteFullName + ' от турнира?'} />
                      </div>
                    </div>
                  ))
                )}
                <Pagination total={entries.length} page={entryPage} pageSize={PAGE_SIZE} onPageChange={setEntryPage} label="участниците в турнира" />
              </div>

              {editingEntry ? (
                <Modal
                  title={competitionIsOver ? "Запиши резултат от турнира" : "Управление на участието"}
                  busy={updateEntryMutation.isPending || removeEntryMutation.isPending}
                  onClose={() => setEditingEntryId(null)}
                >
                  <form
                    className="entry-editor"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const payload: TournamentEntryUpdateRequest = competitionIsOver
                        ? { attended: entryDraft.attended, placement: entryDraft.placement }
                        : {
                            ageCategory: entryDraft.ageCategory || undefined,
                            weightCategory: entryDraft.weightCategory || undefined,
                          };
                      updateEntryMutation.mutate({ entryId: editingEntry.id, payload });
                    }}
                  >
                    <div className="entry-editor-athlete">
                      <div>
                        <p className="eyebrow">Участник</p>
                        <h3>{editingEntry.athleteFullName}</h3>
                        <p className="muted">{(editingEntry.ageCategory && (ageCategoryLabel[editingEntry.ageCategory] ?? editingEntry.ageCategory)) || "Без възрастова категория"} · {(editingEntry.weightCategory && (weightCategoryLabel[editingEntry.weightCategory] ?? editingEntry.weightCategory)) || "Без теглова категория"}</p>
                      </div>
                      <button type="button" className="secondary-button small" onClick={() => onOpenAthlete(editingEntry.athleteId)}>
                        Отвори профила
                      </button>
                    </div>

                    {competitionIsOver ? (
                      <>
                        <fieldset className="entry-editor-fieldset">
                          <legend className="field-label">Присъствие</legend>
                          <div className="entry-status-options">
                            <button
                              type="button"
                              className={cn('entry-status-option', entryDraft.attended && 'is-selected')}
                              aria-pressed={entryDraft.attended}
                              onClick={() => setEntryDraft((current) => ({ ...current, attended: true }))}
                            >
                              <span className="status-dot attended" aria-hidden="true" />
                              <span><strong>Участвал</strong><small>Членът участва</small></span>
                            </button>
                            <button
                              type="button"
                              className={cn('entry-status-option', !entryDraft.attended && 'is-selected')}
                              aria-pressed={!entryDraft.attended}
                              onClick={() => setEntryDraft((current) => ({ ...current, attended: false }))}
                            >
                              <span className="status-dot planned" aria-hidden="true" />
                              <span><strong>Отсъствал</strong><small>Членът не участва</small></span>
                            </button>
                          </div>
                        </fieldset>

                        <div className="field">
                          <label className="field-label" htmlFor="entry-placement">Класиране</label>
                          <Select
                            id="entry-placement"
                            className="input"
                            value={entryDraft.placement}
                            onChange={(event) => setEntryDraft((current) => ({ ...current, placement: event.target.value }))}
                          >
                            <option value="">Няма записано класиране</option>
                            {entryDraft.placement && !PLACEMENT_OPTIONS.some((option) => option.value === entryDraft.placement) ? (
                              <option value={entryDraft.placement}>{entryDraft.placement}</option>
                            ) : null}
                            {PLACEMENT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                          </Select>
                          <p className="field-hint">Изберете крайното място на участника.</p>
                        </div>
                      </>
                    ) : (
                      <div className="entry-planning-fields">
                        <div className="field">
                          <label className="field-label" htmlFor="planning-age-category">Възрастова категория</label>
                          <Select
                            id="planning-age-category"
                            className="input"
                            value={entryDraft.ageCategory}
                            onChange={(event) => setEntryDraft((current) => ({ ...current, ageCategory: event.target.value as AgeCategory | '' }))}
                          >
                            <option value="">Не е зададена</option>
                            {entryDraft.ageCategory && !AGE_CATEGORIES.includes(entryDraft.ageCategory) && <option value={entryDraft.ageCategory}>{ageCategoryLabel[entryDraft.ageCategory] ?? entryDraft.ageCategory}</option>}
                            {AGE_CATEGORIES.map((value) => <option key={value} value={value}>{ageCategoryLabel[value]}</option>)}
                          </Select>
                        </div>
                        <div className="field">
                          <label className="field-label" htmlFor="planning-weight-category">Теглова категория</label>
                          <Select
                            id="planning-weight-category"
                            className="input"
                            value={entryDraft.weightCategory}
                            onChange={(event) => setEntryDraft((current) => ({ ...current, weightCategory: event.target.value as WeightCategory | '' }))}
                          >
                            <option value="">Не е зададена</option>
                            {entryDraft.weightCategory && !WEIGHT_CATEGORIES.includes(entryDraft.weightCategory) && <option value={entryDraft.weightCategory}>{weightCategoryLabel[entryDraft.weightCategory] ?? entryDraft.weightCategory}</option>}
                            {WEIGHT_CATEGORIES.map((value) => <option key={value} value={value}>{weightCategoryLabel[value]}</option>)}
                          </Select>
                        </div>
                      </div>
                    )}

                    {updateEntryMutation.error || removeEntryMutation.error ? (
                      <div className="error-banner" role="alert">{getErrorMessage(updateEntryMutation.error ?? removeEntryMutation.error)}</div>
                    ) : null}

                    <div className="entry-editor-actions">
                      {!competitionIsOver && <WidgetActions label={editingEntry.athleteFullName} busy={updateEntryMutation.isPending || removeEntryMutation.isPending}
                        removeLabel="Премахни участието" onRemove={() => removeEntryMutation.mutateAsync(editingEntry.id)} />}
                      <button className="primary-button" type="submit" disabled={updateEntryMutation.isPending || removeEntryMutation.isPending}>
                        {updateEntryMutation.isPending ? "Запазване…" : competitionIsOver ? "Запази резултата" : "Запази участието"}
                      </button>
                    </div>
                  </form>
                </Modal>
              ) : null}
              </>}
            </div>
          ) : null}
        </section>
      )}
    </section>
  );
}

function StatButton({ label, value, onClick }: { label: string; value: string; onClick?: () => void }) {
  return (
    <button type="button" className="stat-card stat-button" onClick={onClick} disabled={!onClick}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
    </button>
  );
}

function InteractiveCard({
  title,
  tone,
  children,
  onClick,
}: {
  title: string;
  tone: 'warning' | 'danger' | 'info';
  children: ReactNode;
  onClick?: () => void;
}) {
  return (
    <button type="button" className={cn('alert-card', 'interactive-card', tone)} onClick={onClick} disabled={!onClick}>
      <strong>{title}</strong>
      <p>{children}</p>
    </button>
  );
}

function MiniMetric({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="mini-metric">
      <span className="field-label">{label}</span>
      <strong>{value}</strong>
    </div>
  );
}

function LoadingState({ label, compact = false }: { label: string; compact?: boolean }) {
  return <div className={cn('loading-state', compact ? 'inline-state' : 'state-card')} role="status"><span>{label}</span><div className="skeleton-grid"><i /><i /><i /><i /></div></div>;
}

function ErrorState({ message, compact = false }: { message: string; compact?: boolean }) {
  const client = useQueryClient();
  return <div className={cn(compact ? 'inline-error' : 'state-card error')} role="alert"><strong>Изгледът не се обнови</strong><p>{message}</p><button type="button" className="secondary-button" onClick={() => void client.invalidateQueries()}>Опитай отново</button></div>;
}

function EmptyCard({ text }: { text: string }) {
  return <div className="empty-card">{text}</div>;
}

function NavIcon({ view }: { view: ViewKey }) {
  const paths: Record<ViewKey, ReactNode> = {
    athletes: <><circle cx="9" cy="8" r="3" /><path d="M3 21v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5" /></>,
    payments: <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="M3 10h18M7 15h4" /></>,
    tournaments: <><path d="M7 3h10v5a5 5 0 0 1-10 0V3ZM7 5H3v3a4 4 0 0 0 5 4m9-7h4v3a4 4 0 0 1-5 4M12 13v5m-5 3h10m-8-3h6" /></>,
    exams: <><rect x="5" y="4" width="14" height="16" rx="2" /><path d="m8 12 3 3 5-6" /></>,
    camps: <><path d="M3 20 12 4l9 16H3Zm5 0 4-7 4 7" /></>,
    training: <><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 11h18m-13 4h2m4 0h2"/></>,
    documents: <><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9l-6-6Z M14 3v6h6M8 14h8m-8 4h5" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>,
  };
  return <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[view]}</svg>;
}
