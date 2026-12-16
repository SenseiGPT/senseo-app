import { localAthletes } from './localAthletes';
type Services = ReturnType<typeof localAthletes>;
/** Resolve the native bridge on use, after preload has initialized it. */
export function nativeApi<T extends object>(select: (services: Services) => T): T {
  return new Proxy({} as T, { get: (_, property) => {
    if (!window.localDojo) throw new Error('Отвори Dojo от инсталираното приложение.');
    return Reflect.get(select(localAthletes(window.localDojo)), property);
  } });
}
