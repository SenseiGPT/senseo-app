import { useEffect, useState, type FormEvent } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { App } from '../App';
import { localAthletes, type LocalMemberTransport } from '../api/localAthletes';
import type { BackupControls } from './LocalBackups';
import { LocalUpdates, type LocalUpdateControls } from './LocalUpdates';
import { LocalPasswordForm, type PasswordControls } from './LocalSecurity';
import { AppVersion } from './AppVersion';

interface Profile { username: string; password: string }
interface Club { workspaceName: string; displayName: string; username: string; recoveryKeyPending?: boolean }
export interface LocalDojoControl extends LocalMemberTransport, BackupControls, LocalUpdateControls, PasswordControls {
  status(): Promise<{ initialized: boolean }>;
  onboard(profile: Profile & { club: string; owner: string }): Promise<Club>;
  login(profile: Profile): Promise<Club>;
  lock(): Promise<void>;
  saveRecoveryKey(): Promise<boolean>;
  backup(): Promise<boolean>;
  restore(): Promise<boolean>;
}

declare global { interface Window { localDojo?: LocalDojoControl } }

export function LocalDojo({ local }: { local: LocalDojoControl }) {
  const queryClient = useQueryClient();
  const [initialized, setInitialized] = useState<boolean>();
  const [club, setClub] = useState<Club>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [keyPending, setKeyPending] = useState(false);
  const [creating, setCreating] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [loginUsername, setLoginUsername] = useState('');

  function passwordSaved(username: string) {
    queryClient.clear(); setClub(undefined); setInitialized(true); setRecovering(false);
    setLoginUsername(username); setError(''); setNotice('Паролата е променена. Влез с новата парола.');
  }

  async function perform(action: () => Promise<void>) {
    setBusy(true);
    setError('');
    setNotice('');
    try { await action(); }
    catch (failure) { setError(failure instanceof Error ? failure.message : 'Операцията не завърши.'); }
    finally { setBusy(false); }
  }

  async function load() { setInitialized((await local.status()).initialized); }

  useEffect(() => { void perform(load); }, [local]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const profile = { username: String(values.get('username')).trim(), password: String(values.get('password')) };
    void perform(async () => {
      const activeClub = initialized ? await local.login(profile) : await local.onboard({
        ...profile, club: String(values.get('club')).trim(), owner: String(values.get('owner')).trim(),
      });
      setKeyPending(!initialized || activeClub.recoveryKeyPending === true);
      setClub(activeClub);
      setInitialized(true);
      form.reset();
    });
  }

  if (club && !keyPending) return <>
    <App local={{ username: club.username, workspaceName: club.workspaceName, members: localAthletes(local),
      backupControls: local,
      updateControls: local,
      passwordControls: local, onPasswordSaved: passwordSaved,
      lock: () => perform(async () => { await local.lock(); queryClient.clear(); setClub(undefined); }),
      backup: () => perform(async () => { if (await local.backup()) setNotice('Архивът е създаден.'); }),
    }} />
    <div className="local-notifications"><LocalUpdates controls={local} banner />
    {(busy || error || notice) && <aside className="system-update-notice" aria-label="Локални операции">
      {error ? <p role="alert">{error}</p> : <p role="status">{busy ? 'Изчакай…' : notice}</p>}
      {!busy && <button className="secondary-button" type="button" onClick={() => { setError(''); setNotice(''); }}>Затвори</button>}
    </aside>}</div>
  </>;

  const title = club?.workspaceName ?? (recovering ? 'Възстанови достъпа' : initialized ? 'Вход в клуба' : creating ? 'Нов клуб' : 'Първо пускане');
  return (
    <main className="onboarding-page local-dojo">
      <div className="onboarding-identity">
        <AppVersion controls={local} />
        <header className="onboarding-brand"><span className="brand-mark" aria-hidden="true">道</span><strong>Dojo</strong><span>Тестов локален режим</span></header>
      </div>
      <section className="onboarding-panel local-dojo-panel" aria-labelledby="local-title" aria-busy={busy}>
        <h1 id="local-title">{title}</h1>
        {initialized === undefined && (error ? <button className="primary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => void perform(load)}>Опитай отново</button> : <div className="system-skeleton" aria-hidden="true" />)}
        {initialized === false && !creating && <div className="local-dojo-actions">
          <button className="primary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => { setError(''); setCreating(true); }}>Създай клуб</button>
          <button className="secondary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => void perform(async () => {
            if (await local.restore()) { await load(); setNotice('Архивът е възстановен. Влез със съществуващия профил.'); }
          })}>Възстанови архив</button>
        </div>}
        {recovering && <>
          <p className="muted">Избери нова парола и оригиналния .key файл за този клуб. Данните и потребителското име се запазват.</p>
          <LocalPasswordForm controls={local} recovery onSaved={passwordSaved} onBusyChange={setBusy} />
          <button className="secondary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => {setRecovering(false);setError('');}}>Назад към входа</button>
        </>}
        {!club && !recovering && (initialized || creating) && <form onSubmit={submit}>
          {!initialized && <>
            <div className="field"><label htmlFor="local-club">Име на клуба</label><input id="local-club" className="input" name="club" required maxLength={120} /></div>
            <div className="field"><label htmlFor="local-owner">Име на сенсея</label><input id="local-owner" className="input" name="owner" autoComplete="name" required maxLength={120} /></div>
          </>}
          <div className="field"><label htmlFor="local-user">Потребителско име</label><input key={loginUsername} defaultValue={loginUsername} id="local-user" className="input" name="username" autoComplete="username" pattern="[A-Za-z0-9_.@\-]{3,80}" required maxLength={80} /></div>
          <div className="field"><label htmlFor="local-password">Парола</label><input id="local-password" className="input" name="password" type="password" autoComplete={initialized ? 'current-password' : 'new-password'} aria-describedby={initialized ? undefined : 'local-password-hint'} required minLength={initialized ? undefined : 12} maxLength={72} />
            {!initialized && <small id="local-password-hint" className="muted">Използвай поне 12 знака.</small>}
          </div>
          <div className="local-dojo-actions">
            <button className="primary-button" type="submit" disabled={busy} aria-disabled={busy}>{initialized ? 'Влез' : 'Създай клуб'}</button>
            {!initialized && <button className="secondary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => { setError(''); setCreating(false); }}>Назад</button>}
          </div>
        </form>}
        {initialized && !club && !recovering && <button className="secondary-button local-forgot-password" type="button" disabled={busy} aria-disabled={busy} onClick={() => { setError(''); setNotice(''); setRecovering(true); }}>Забравена парола</button>}
        {club && <>
          <p className="muted">{club.displayName}</p>
          <p>Запази ключа отделно от архивите. Той ще е нужен за прехвърляне на клуба на друг лаптоп.</p>
          <div className="local-dojo-actions">
            <button className="primary-button" type="button" disabled={busy} aria-disabled={busy} onClick={() => void perform(async () => {
              if (await local.saveRecoveryKey()) { setKeyPending(false); setNotice('Ключът за възстановяване е запазен.'); }
            })}>Запази ключа</button>
          </div>
        </>}
        {busy && <p role="status" className="muted">Изчакай…</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert" className="error-banner">{error}</p>}
      </section>
    </main>
  );
}
