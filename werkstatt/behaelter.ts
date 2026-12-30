// Gemeinsame Einstellungen für alle Container: kein Netz, keine Rechte, nur der eigene Arbeitsordner.
import { execFile } from 'node:child_process';

export const ABSCHOTTUNG = (speicher: string) => ['--rm',
  '--network', 'none', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--read-only', '--user', '1000:1000',
  '--tmpfs', '/tmp:rw,noexec,nosuid,size=300m', '--tmpfs', '/home/node:rw,noexec,nosuid,size=300m,uid=1000,gid=1000',
  '--tmpfs', '/node_modules/.vite-temp:rw,noexec,nosuid,size=50m,uid=1000,gid=1000',
  '--memory', speicher, '--memory-swap', speicher, '--cpus', '2', '--pids-limit', '400', '--log-driver', 'none'];

/** Baut das Spiel zur Probe, ohne KI. Der Ordner muss dem Nutzer 1000 gehören. Gibt null zurück oder die Fehlermeldung. */
export function baue(ordner: string, name: string): Promise<string | null> {
  return new Promise(ok => execFile('docker', ['run', '--name', name, ...ABSCHOTTUNG('1200m'), '-v', `${ordner}:/arbeit`, 'buero-agent', 'npx', 'vite', 'build'],
    { encoding: 'utf8', timeout: 240_000, maxBuffer: 20e6 }, (e, aus, err) => {
      if (!e) return ok(null);
      execFile('docker', ['kill', name], () => {});
      ok(`${aus}\n${err}`.replace(/\x1b\[[0-9;]*m/g, '').trim().slice(-1500) || e.message.slice(0, 500));
    }));
}
