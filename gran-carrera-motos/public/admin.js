// Panel privado del jefe: participantes, fotos, exclusión secreta y control de la carrera
(function () {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const socket = io({ transports: ['websocket', 'polling'] });
  let pw = sessionStorage.getItem('gcm_pw') || '';
  let data = { participants: [], excludedId: null, phase: 'lobby', max: 15 };
  let editing = null; // id en edición
  const PH = { lobby: '🟢 Lista para iniciar', intro: '🎤 Presentando pilotos…', countdown: '⏱ Cuenta regresiva…', race: '🏁 Carrera en curso', results: '🏆 Carrera terminada' };

  function toast(t) { const el = $('#toast'); el.textContent = t; el.classList.add('show'); clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove('show'), 2600); }
  function login() {
    socket.emit('a:login', pw, (r) => {
      if (!r.ok) { sessionStorage.removeItem('gcm_pw'); $('#login').classList.remove('hidden'); $('#app').classList.add('hidden'); $('#lerr').textContent = pw ? 'Contraseña incorrecta' : ''; return; }
      sessionStorage.setItem('gcm_pw', pw); $('#login').classList.add('hidden'); $('#app').classList.remove('hidden'); apply(r);
    });
  }
  $('#enter').onclick = () => { pw = $('#pw').value; login(); };
  $('#pw').addEventListener('keydown', e => e.key === 'Enter' && $('#enter').click());
  socket.on('connect', () => pw && login());
  socket.on('a:list', apply);
  socket.on('a:phase', d => { data.phase = d.phase; renderStatus(); });
  socket.on('a:results', r => { $('#status').className = 'status win'; $('#status').textContent = '🏆 Ganó: ' + r.winner; });

  const call = (ev, payload) => new Promise(res => socket.timeout(10000).emit(ev, payload, (err, r) => res(err ? { ok: false, error: 'Sin conexión' } : r)));
  function apply(r) { data = { ...data, ...r }; render(); }

  function renderStatus() {
    const busy = data.phase !== 'lobby' && data.phase !== 'results';
    const st = $('#status'); if (!st.classList.contains('win') || data.phase !== 'results') { st.className = 'status' + (busy ? ' race' : ''); st.textContent = PH[data.phase] || data.phase; }
    $('#start').disabled = busy; $('#save').disabled = busy;
  }
  function render() {
    renderStatus();
    $('#cnt').textContent = `${data.participants.length}/${data.max}`;
    const box = $('#list'); box.innerHTML = '';
    if (!data.participants.length) box.innerHTML = '<div class="secret">Aún no hay participantes. Agrégalos arriba con su nombre y foto.</div>';
    data.participants.forEach((p, i) => {
      const el = document.createElement('div'); el.className = 'p' + (p.id === data.excludedId ? ' ex' : '');
      el.innerHTML = `${p.face ? '<img alt="">' : '<div class="ini"></div>'}<div class="nm"><b></b><label><input type="checkbox"> No puede ganar</label></div><button title="Editar">✏️</button><button class="dng" title="Eliminar">🗑</button>`;
      if (p.face) el.querySelector('img').src = p.face; else el.querySelector('.ini').textContent = p.name[0].toUpperCase();
      el.querySelector('b').textContent = `${i + 1}. ${p.name}`;
      const chk = el.querySelector('input'); chk.checked = p.id === data.excludedId;
      chk.onchange = async () => { const r = await call('a:exclude', { id: chk.checked ? p.id : null }); if (!r.ok) { toast(r.error); chk.checked = !chk.checked; } else { apply(r); toast(chk.checked ? '🔒 Guardado en secreto' : 'Exclusión quitada'); } };
      const [edit, del] = el.querySelectorAll('button');
      edit.onclick = () => startEdit(p);
      del.onclick = async () => { if (!confirm(`¿Eliminar a ${p.name}?`)) return; const r = await call('a:remove', { id: p.id }); r.ok ? apply(r) : toast(r.error); if (editing === p.id) resetEditor(); };
      box.appendChild(el);
    });
  }

  $('#start').onclick = async () => {
    const ex = data.participants.find(p => p.id === data.excludedId);
    const msg = `¿Iniciar la carrera de ${$('#dur').selectedOptions[0].text} con ${data.participants.length} participantes?` + (ex ? `\n\n(${ex.name} no puede ganar)` : '\n\n(Nadie está excluido)');
    if (!confirm(msg)) return;
    const r = await call('a:start', { duration: Number($('#dur').value) }); if (!r.ok) toast(r.error);
  };
  $('#reset').onclick = async () => { if (!confirm('¿Volver a la pantalla inicial? (no borra participantes)')) return; const r = await call('a:reset'); if (!r.ok) toast(r.error); };

  // ── editor con recorte de foto ──
  const cc = $('#cc'), g = cc.getContext('2d');
  let img = null, zoom = 1, ox = 0, oy = 0, faceChanged = false, existingFace = '';
  function draw() {
    g.fillStyle = '#0b0f18'; g.fillRect(0, 0, 320, 320);
    if (!img) return;
    const base = 320 / Math.min(img.naturalWidth, img.naturalHeight), s = base * zoom;
    const w = img.naturalWidth * s, h = img.naturalHeight * s;
    g.drawImage(img, 160 - w / 2 + ox, 160 - h / 2 + oy, w, h);
  }
  function clampOff() {
    if (!img) return; const base = 320 / Math.min(img.naturalWidth, img.naturalHeight), s = base * zoom;
    const mx = Math.max(0, (img.naturalWidth * s - 320) / 2), my = Math.max(0, (img.naturalHeight * s - 320) / 2);
    ox = Math.max(-mx, Math.min(mx, ox)); oy = Math.max(-my, Math.min(my, oy));
  }
  function loadFile(f) {
    if (!f) return;
    const url = URL.createObjectURL(f), im = new Image();
    im.onload = () => { img = im; zoom = 1.25; ox = 0; oy = Math.min(0, (im.naturalHeight - im.naturalWidth) > 0 ? 40 : 0); clampOff(); faceChanged = true; $('#ph').classList.add('hidden'); $('#zoom').classList.remove('hidden'); $('#hint').classList.remove('hidden'); $('#zoom').value = zoom; draw(); };
    im.onerror = () => toast('No se pudo leer la foto');
    im.src = url;
  }
  $('#cam').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
  $('#gal').onchange = e => { loadFile(e.target.files[0]); e.target.value = ''; };
  $('#zoom').oninput = e => { zoom = Number(e.target.value); clampOff(); draw(); };
  let drag = null;
  $('#crop').addEventListener('pointerdown', e => { if (!img) return; drag = { x: e.clientX, y: e.clientY, ox, oy }; $('#crop').setPointerCapture(e.pointerId); });
  $('#crop').addEventListener('pointermove', e => { if (!drag) return; const k = 320 / $('#crop').clientWidth; ox = drag.ox + (e.clientX - drag.x) * k; oy = drag.oy + (e.clientY - drag.y) * k; clampOff(); draw(); });
  $('#crop').addEventListener('pointerup', () => drag = null);
  function exportFace() {
    if (!img) return '';
    const out = document.createElement('canvas'); out.width = out.height = 320; const o = out.getContext('2d');
    const base = 320 / Math.min(img.naturalWidth, img.naturalHeight), s = base * zoom, w = img.naturalWidth * s, h = img.naturalHeight * s;
    o.drawImage(img, 160 - w / 2 + ox, 160 - h / 2 + oy, w, h);
    return out.toDataURL('image/jpeg', 0.85);
  }
  function resetEditor() {
    editing = null; img = null; faceChanged = false; existingFace = ''; $('#name').value = '';
    $('#ph').classList.remove('hidden'); $('#zoom').classList.add('hidden'); $('#hint').classList.add('hidden');
    $('#edtitle').textContent = 'Agregar participante'; $('#save').textContent = '➕ Agregar'; $('#cancel').classList.add('hidden'); $('#eerr').textContent = ''; draw();
  }
  function startEdit(p) {
    resetEditor(); editing = p.id; $('#name').value = p.name; existingFace = p.face;
    $('#edtitle').textContent = 'Corregir: ' + p.name; $('#save').textContent = '💾 Guardar cambios'; $('#cancel').classList.remove('hidden');
    if (p.face) { const im = new Image(); im.onload = () => { img = im; zoom = 1; ox = oy = 0; faceChanged = false; $('#ph').classList.add('hidden'); $('#zoom').classList.remove('hidden'); $('#hint').classList.remove('hidden'); $('#zoom').value = 1; draw(); }; im.src = p.face; }
    $('#editor').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  $('#cancel').onclick = resetEditor;
  $('#save').onclick = async () => {
    const name = $('#name').value.trim();
    if (!name) { $('#eerr').textContent = 'Escribe el nombre'; return; }
    $('#save').disabled = true;
    let r;
    if (editing) {
      const payload = { id: editing, name };
      if (faceChanged || (img && zoom !== 1) || (img && (ox || oy))) payload.face = exportFace();
      r = await call('a:update', payload);
    } else {
      if (!img && !confirm('¿Agregar sin foto? Se mostrará la inicial del nombre.')) { $('#save').disabled = false; return; }
      r = await call('a:add', { name, face: exportFace() });
    }
    $('#save').disabled = false;
    if (!r.ok) { $('#eerr').textContent = r.error; return; }
    apply(r); toast(editing ? 'Cambios guardados ✅' : `${name} agregado ✅`); resetEditor();
  };
  draw();
})();
