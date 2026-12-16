import { useState, type FormEvent } from 'react';
import { cn } from '../lib/cn';

export interface PasswordControls {
  changePassword(input: { currentPassword: string; password: string }): Promise<{ username: string }>;
  resetPassword(input: { password: string }): Promise<{ username: string } | false>;
}
interface FormProps {
  recovery?: boolean;
  controls: PasswordControls;
  onSaved(username: string): void;
  onBusyChange?(busy: boolean): void;
}

export function LocalPasswordForm({ recovery = false, controls, onSaved, onBusyChange }: FormProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [validation, setValidation] = useState('');
  const prefix = recovery ? 'recovery' : 'change';
  function validate(form: HTMLFormElement) {
    const values = new FormData(form), password = String(values.get('password'));
    const message = password.length < 12 ? 'Използвай поне 12 знака.'
      : new TextEncoder().encode(password).length > 72 ? 'Паролата е твърде дълга. Използвай по-кратка.'
      : password !== String(values.get('confirmation')) ? 'Двете пароли не съвпадат.' : '';
    setValidation(message); return !message;
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget;
    if (!validate(form)) return;
    const values = new FormData(form), password = String(values.get('password'));
    setBusy(true); onBusyChange?.(true); setError('');
    try {
      const result = recovery ? await controls.resetPassword({ password })
        : await controls.changePassword({ currentPassword: String(values.get('currentPassword')), password });
      if (!result) { setError('Не е избран ключ. Избери .key файла, за да продължиш.'); return; }
      form.reset(); onSaved(result.username);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Паролата не се промени. Опитай отново.'); }
    finally { setBusy(false); onBusyChange?.(false); }
  }
  return <form className="local-password-form" onSubmit={event => void submit(event)} aria-busy={busy}>
    {!recovery && <div className="field"><label htmlFor={`${prefix}-current`}>Текуща парола</label>
      <input id={`${prefix}-current`} className="input" name="currentPassword" type="password" autoComplete="current-password" required disabled={busy} /></div>}
    <div className="field"><label htmlFor={`${prefix}-password`}>Нова парола</label>
      <input id={`${prefix}-password`} className={cn('input', !!validation && 'input-invalid')} name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={72} disabled={busy} aria-describedby={`${prefix}-hint ${prefix}-validation`} aria-invalid={!!validation} />
      <small id={`${prefix}-hint`} className="muted">Използвай поне 12 знака.</small></div>
    <div className="field"><label htmlFor={`${prefix}-confirmation`}>Повтори новата парола</label>
      <input id={`${prefix}-confirmation`} className={cn('input', !!validation && 'input-invalid')} name="confirmation" type="password" autoComplete="new-password" required disabled={busy} onBlur={event => { if (event.currentTarget.form) validate(event.currentTarget.form); }} aria-describedby={`${prefix}-validation`} aria-invalid={!!validation} /></div>
    <p id={`${prefix}-validation`} className="error-message" role={validation ? 'alert' : undefined}>{validation}</p>
    {error && <p className="error-banner" role="alert">{error}</p>}
    <button className="primary-button" type="submit" disabled={busy} aria-disabled={busy}>{busy ? 'Запазване…' : recovery ? 'Избери ключ и запази паролата' : 'Запази новата парола'}</button>
    <p className="muted">Преди промяната се създава архив. След успех влез с новата парола. Ключът за възстановяване остава същият.</p>
  </form>;
}

export function LocalSecurity({ controls, onSaved }: { controls: PasswordControls; onSaved(username: string): void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return <section className="panel settings-identity-panel workspace-settings-page local-security" aria-labelledby="local-security-title">
    <p className="eyebrow">Локален профил</p><h3 id="local-security-title">Сигурност</h3>
    <p className="muted">Промени паролата за вход в клуба.</p>
    <button className="secondary-button" type="button" disabled={busy} aria-disabled={busy} aria-expanded={open} aria-controls="local-change-password" onClick={() => setOpen(!open)}>{open ? 'Откажи смяната' : 'Смени паролата'}</button>
    {open && <div id="local-change-password"><LocalPasswordForm controls={controls} onSaved={onSaved} onBusyChange={setBusy} /></div>}
  </section>;
}
