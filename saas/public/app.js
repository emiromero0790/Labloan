const API = (window.APP_CONFIG && window.APP_CONFIG.apiBase) || '';
const $ = id => document.getElementById(id);
const el = (tag, props, ...kids) => {
  const n = document.createElement(tag);
  Object.assign(n, props || {});
  kids.forEach(k => n.append(k));
  return n;
};
let me = null;

async function api(path, opts = {}) {
  const res = await fetch(API + path, {
    credentials: 'include',
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body,
  });
  let data = null;
  if (res.status !== 204) { try { data = await res.json(); } catch (e) { data = null; } }
  if (!res.ok) throw Object.assign(new Error((data && data.error) || 'Error'), { status: res.status });
  return data;
}

function msg(text, bad) {
  const m = $('msg');
  m.textContent = text || '';
  m.className = bad ? 'err' : 'ok';
}

async function act(fn, okText) {
  try {
    await fn();
    msg(okText || '');
  } catch (e) {
    msg('Error ' + (e.status || '') + ': ' + e.message, true);
    if (e.status === 401) await load();
  }
}

const refresh = () => Promise.all([loadEquipment(), loadLoans()]);

async function loadEquipment() {
  const rows = await api('/api/equipment');
  const tb = $('eqTable').tBodies[0];
  tb.replaceChildren();
  for (const e of rows) {
    const acts = el('td');
    acts.append(el('button', { textContent: 'Historial', onclick: () => showHistory(e) }));
    if (me.role === 'capturista') {
      if (e.status === 'disponible') acts.append(el('button', { textContent: 'Prestar', onclick: () => lend(e) }));
      acts.append(el('button', { textContent: 'Eliminar', onclick: () => remove(e) }));
    }
    tb.append(el('tr', {},
      el('td', { textContent: e.name }),
      el('td', { textContent: e.serial }),
      el('td', { textContent: e.status }),
      acts));
  }
}

async function loadLoans() {
  const rows = await api('/api/loans');
  const tb = $('loanTable').tBodies[0];
  tb.replaceChildren();
  for (const l of rows) {
    const acts = el('td');
    if (me.role === 'capturista' && !l.returned_at) {
      acts.append(el('button', { textContent: 'Devolver', onclick: () => giveBack(l) }));
    }
    tb.append(el('tr', {},
      el('td', { textContent: l.equipment }),
      el('td', { textContent: l.borrower }),
      el('td', { textContent: new Date(l.loaned_at).toLocaleString() }),
      el('td', { textContent: l.returned_at ? new Date(l.returned_at).toLocaleString() : '-' }),
      acts));
  }
}

async function loadMembers() {
  const rows = await api('/api/members');
  const tb = $('memTable').tBodies[0];
  tb.replaceChildren();
  for (const m of rows) {
    const sel = el('select', {});
    ['admin', 'capturista', 'lector'].forEach(r => sel.append(el('option', { value: r, textContent: r, selected: r === m.role })));
    sel.disabled = m.email === me.email;
    sel.onchange = () => act(async () => {
      await api('/api/members/' + m.id, { method: 'PUT', body: JSON.stringify({ role: sel.value }) });
      await loadMembers();
    }, 'Rol actualizado');
    tb.append(el('tr', {}, el('td', { textContent: m.email }), el('td', {}, sel)));
  }
}

function showHistory(e) {
  act(async () => {
    const events = await api('/api/equipment/' + e.id + '/events');
    $('histName').textContent = e.name;
    const ul = $('histList');
    ul.replaceChildren();
    if (events.length === 0) ul.append(el('li', { textContent: 'Sin eventos' }));
    events.forEach(ev => ul.append(el('li', {
      textContent: new Date(ev.ts).toLocaleString() + ' - ' + ev.type + ' - ' + JSON.stringify(ev.detail),
    })));
    $('histView').hidden = false;
  });
}

function lend(e) {
  const borrower = window.prompt('Prestar "' + e.name + '" a:');
  if (!borrower) return;
  act(async () => {
    await api('/api/loans', { method: 'POST', body: JSON.stringify({ equipmentId: e.id, borrower }) });
    await refresh();
  }, 'Prestamo registrado');
}

function giveBack(l) {
  act(async () => {
    await api('/api/loans/' + l.id + '/return', { method: 'POST' });
    await refresh();
  }, 'Devolucion registrada');
}

function remove(e) {
  if (!window.confirm('Eliminar "' + e.name + '"?')) return;
  act(async () => {
    await api('/api/equipment/' + e.id, { method: 'DELETE' });
    await refresh();
  }, 'Equipo eliminado');
}

async function load() {
  try { me = await api('/api/me'); } catch (e) { me = null; }
  $('loginView').hidden = !!me;
  $('appView').hidden = !me;
  $('who').hidden = !me;
  if (!me) return;
  $('whoText').textContent = me.email + ' | ' + me.org + ' | rol: ' + me.role;
  $('eqForm').hidden = me.role !== 'capturista';
  $('membersView').hidden = me.role !== 'admin';
  $('histView').hidden = true;
  await act(async () => {
    await refresh();
    if (me.role === 'admin') await loadMembers();
  });
}

$('loginForm').addEventListener('submit', ev => {
  ev.preventDefault();
  act(async () => {
    await api('/api/login', { method: 'POST', body: JSON.stringify({ email: $('email').value, password: $('password').value }) });
    $('password').value = '';
    await load();
  });
});

$('eqForm').addEventListener('submit', ev => {
  ev.preventDefault();
  act(async () => {
    await api('/api/equipment', { method: 'POST', body: JSON.stringify({ name: $('eqName').value, serial: $('eqSerial').value }) });
    $('eqName').value = '';
    $('eqSerial').value = '';
    await refresh();
  }, 'Equipo agregado');
});

$('logout').addEventListener('click', () => act(async () => {
  await api('/api/logout', { method: 'POST' });
  await load();
}));

load();
