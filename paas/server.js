const express = require('express');
const app = express();
const VERSION = 'v' + require('./package.json').version;
const PORT = process.env.PORT || 8080;
const messages = [];

app.disable('x-powered-by');
app.use(express.urlencoded({ extended: false, limit: '5kb' }));
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Content-Security-Policy', "default-src 'self'; style-src 'unsafe-inline'");
  next();
});

const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));

function page(error, ok) {
  const rows = messages.slice(-10).map(m => `<li>${esc(m.nombre)} (${esc(m.correo)}): ${esc(m.mensaje)}</li>`).join('');
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>LabLoan PaaS</title></head>
<body style="font-family:sans-serif;max-width:600px;margin:2rem auto">
<h1 style="color:#0a6">LabLoan - Buzon de solicitudes (NUEVA VERSION)</h1>
<p><strong>Version de la app: ${esc(VERSION)}</strong></p>
${error ? `<p style="color:#b00">${esc(error)}</p>` : ''}${ok ? '<p style="color:#070">Solicitud recibida.</p>' : ''}
<form method="post" action="/solicitud">
<p><label>Nombre <input name="nombre" maxlength="60" required></label></p>
<p><label>Correo <input name="correo" type="email" maxlength="80" required></label></p>
<p><label>Mensaje <textarea name="mensaje" maxlength="300" required></textarea></label></p>
<button>Enviar</button></form>
<h2>Ultimas solicitudes</h2><ul>${rows}</ul></body></html>`;
}

app.get('/', (req, res) => res.send(page()));
app.get('/health', (req, res) => res.status(200).json({ status: 'ok', version: VERSION }));

app.post('/solicitud', (req, res) => {
  const nombre = String(req.body.nombre || '').trim();
  const correo = String(req.body.correo || '').trim();
  const mensaje = String(req.body.mensaje || '').trim();
  if (nombre.length < 2 || nombre.length > 60) return res.status(400).send(page('Nombre invalido (2 a 60 caracteres).'));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(correo) || correo.length > 80) return res.status(400).send(page('Correo invalido.'));
  if (mensaje.length < 3 || mensaje.length > 300) return res.status(400).send(page('Mensaje invalido (3 a 300 caracteres).'));
  messages.push({ nombre, correo, mensaje });
  res.send(page(null, true));
});

app.listen(PORT, () => console.log(`labloan-paas ${VERSION} en puerto ${PORT}`));