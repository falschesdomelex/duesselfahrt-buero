// Bittet die Werkstatt, den bereitgelegten Spielstand zu übernehmen. Wird von einspielen.sh aufgerufen.
import http from 'node:http';

const r = http.request({ socketPath: process.env.WERKSTATT_SOCKEL ?? '/run/buero/werkstatt.sock', path: '/einspielen', method: 'POST' }, a => {
  let t = '';
  a.setEncoding('utf8').on('data', x => { t += x; }).on('end', () => {
    const d = JSON.parse(t);
    console.log(d.text ?? d.fehler);
    process.exitCode = d.ok ? 0 : 1;
  });
});
r.on('error', () => { console.log('Die Werkstatt auf dem Server antwortet nicht. Es wurde nichts geändert.'); process.exitCode = 1; });
r.end('{}');
