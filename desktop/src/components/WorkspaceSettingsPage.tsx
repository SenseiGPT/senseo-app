import { WidgetActions } from './WidgetActions';
import { useRef, useState, type ChangeEvent, type Dispatch, type FormEvent, type SetStateAction } from 'react';

export type WorkspaceTheme = 'dojo' | 'midnight' | 'sand';

export interface WorkspacePreferences {
  theme: WorkspaceTheme;
  profileName: string;
  workspaceName: string;
  photoDataUrl: string;
  workspacePhotoDataUrl: string;
}

export const defaultWorkspacePreferences: WorkspacePreferences = {
  theme: 'dojo', profileName: '', workspaceName: 'Dojo', photoDataUrl: '', workspacePhotoDataUrl: '',
};

export function readWorkspacePreferences(username?: string, workspaceName?: string): WorkspacePreferences {
  if (!username) return defaultWorkspacePreferences;
  try {
    const raw = window.localStorage.getItem(`dojo-workspace:${username}`);
    if (!raw) return { ...defaultWorkspacePreferences, workspaceName: workspaceName || defaultWorkspacePreferences.workspaceName };
    const saved = JSON.parse(raw) as Partial<WorkspacePreferences>;
    return {
      theme: saved.theme === 'midnight' || saved.theme === 'sand' ? saved.theme : 'dojo',
      profileName: typeof saved.profileName === 'string' ? saved.profileName : '',
      workspaceName: typeof saved.workspaceName === 'string' && saved.workspaceName.trim() ? saved.workspaceName : 'Dojo',
      photoDataUrl: typeof saved.photoDataUrl === 'string' && saved.photoDataUrl.startsWith('data:image/') ? saved.photoDataUrl : '',
      workspacePhotoDataUrl: typeof saved.workspacePhotoDataUrl === 'string' && saved.workspacePhotoDataUrl.startsWith('data:image/') ? saved.workspacePhotoDataUrl : '',
    };
  } catch { return defaultWorkspacePreferences; }
}

const themes: { id: WorkspaceTheme; name: string; description: string }[] = [
  { id: 'dojo', name: 'Dojo', description: "Топъл графит" },
  { id: 'midnight', name: "Полунощ", description: "Студено синьо" },
  { id: 'sand', name: "Пясък", description: "Мека светлина" },
];

interface WorkspaceSettingsPageProps {
  preferences: WorkspacePreferences;
  username: string;
  onChange: Dispatch<SetStateAction<WorkspacePreferences>>;
  onBack: () => void;
}

export function WorkspaceSettingsPage({ preferences, username, onChange, onBack }: WorkspaceSettingsPageProps) {
  const profileInput = useRef<HTMLInputElement>(null);
  const workspaceInput = useRef<HTMLInputElement>(null);
  const [profileName, setProfileName] = useState(preferences.profileName || username);
  const [workspaceName, setWorkspaceName] = useState(preferences.workspaceName);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  const saveNames = (event: FormEvent) => {
    event.preventDefault();
    if (!profileName.trim() || !workspaceName.trim()) {
      setError("Въведете и двете имена, преди да запазите.");
      return;
    }
    onChange((current) => ({ ...current, profileName: profileName.trim(), workspaceName: workspaceName.trim() }));
    setError('');
    setSaved(true);
  };

  const changeImage = async (event: ChangeEvent<HTMLInputElement>, kind: 'profile' | 'workspace') => {
    const file = event.target.files?.[0];
    if (!file) return;
    event.target.value = '';
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError("Изберете PNG, JPEG или WebP изображение до 10 MB.");
      return;
    }
    try {
      const image = await createImageBitmap(file);
      const canvas = document.createElement('canvas');
      canvas.width = 320;
      canvas.height = 320;
      const context = canvas.getContext('2d');
      if (!context) throw new Error("Обработката на изображения не е налична.");
      const side = Math.min(image.width, image.height);
      context.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, 320, 320);
      image.close();
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      onChange((current) => ({ ...current, [kind === 'profile' ? 'photoDataUrl' : 'workspacePhotoDataUrl']: dataUrl }));
      setError('');
    } catch { setError("Изображението не може да се прочете. Изберете друга снимка."); }
  };

  return (
    <div className="page-stack workspace-settings-page">
      <header className="page-header settings-page-header">
        <div><p className="eyebrow">Предпочитания</p><h2>Настройки на пространството</h2><p className="page-description">Изберете как да изглежда пространството на това устройство.</p></div>
        <button type="button" className="secondary-button" onClick={onBack}>← Назад</button>
      </header>

      <section className="panel settings-theme-panel" aria-labelledby="theme-heading">
        <div className="section-heading"><div><h3 id="theme-heading">Външен вид</h3><p className="muted">Изберете тема. Промяната се прилага веднага.</p></div></div>
        <div className="theme-options">
          {themes.map((theme) => <button key={theme.id} type="button" className="theme-option" aria-pressed={preferences.theme === theme.id} onClick={() => onChange((current) => ({ ...current, theme: theme.id }))}>
            <span className={`theme-swatch theme-swatch-${theme.id}`} aria-hidden="true"><i/><i/></span>
            <span><strong>{theme.name}</strong><small>{theme.description}</small></span>
          </button>)}
        </div>
      </section>

      <form className="settings-identity-form" onSubmit={saveNames}>
        <div className="settings-identity-grid">
          <section className="panel settings-identity-panel widget-action-host" aria-labelledby="profile-heading">
            <h3 id="profile-heading">Вашият профил</h3>
            <p className="muted">Показва се до профила ви в страничното меню.</p>
            <div className="workspace-photo-control">
              <span className="avatar settings-photo-preview">{preferences.photoDataUrl ? <img src={preferences.photoDataUrl} alt="Вашият профил" /> : (preferences.profileName || username).slice(0, 2).toUpperCase()}</span>
              <div>
                <input ref={profileInput} type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" aria-label="Изберете профилна снимка" onChange={(event) => void changeImage(event, 'profile')} />
                {!preferences.photoDataUrl && <button type="button" className="workspace-text-button" onClick={() => profileInput.current?.click()}>Добави снимка</button>}
                {preferences.photoDataUrl && <WidgetActions label="Профилна снимка" onEdit={() => profileInput.current?.click()} onRemove={() => onChange((current) => ({ ...current, photoDataUrl: '' }))} />}
              </div>
            </div>
            <label htmlFor="settings-profile-name">Показвано име</label>
            <input id="settings-profile-name" className="input" maxLength={50} value={profileName} onChange={(event) => { setProfileName(event.target.value); setSaved(false); }} />
          </section>

          <section className="panel settings-identity-panel widget-action-host" aria-labelledby="workspace-heading">
            <h3 id="workspace-heading">Пространство</h3>
            <p className="muted">Показва се в горната част на страничното меню.</p>
            <div className="workspace-photo-control">
              <span className="brand-mark settings-photo-preview">{preferences.workspacePhotoDataUrl ? <img src={preferences.workspacePhotoDataUrl} alt="Лого на пространството" /> : '道'}</span>
              <div>
                <input ref={workspaceInput} type="file" accept="image/png,image/jpeg,image/webp" className="visually-hidden" aria-label="Изберете лого на пространството" onChange={(event) => void changeImage(event, 'workspace')} />
                {!preferences.workspacePhotoDataUrl && <button type="button" className="workspace-text-button" onClick={() => workspaceInput.current?.click()}>Добави лого</button>}
                {preferences.workspacePhotoDataUrl && <WidgetActions label="Лого на пространството" onEdit={() => workspaceInput.current?.click()} onRemove={() => onChange((current) => ({ ...current, workspacePhotoDataUrl: '' }))} />}
              </div>
            </div>
            <label htmlFor="settings-workspace-name">Име на пространството</label>
            <input id="settings-workspace-name" className="input" maxLength={40} value={workspaceName} onChange={(event) => { setWorkspaceName(event.target.value); setSaved(false); }} />
          </section>
        </div>
        {error && <p className="settings-feedback is-error" role="alert">{error}</p>}
        {saved && <p className="settings-feedback" role="status">Имената са запазени.</p>}
        <div className="settings-save-row"><p className="muted">Запазва се на това устройство. Профилът за вход остава същият.</p><button type="submit" className="primary-button">Запази имената</button></div>
      </form>
    </div>
  );
}
