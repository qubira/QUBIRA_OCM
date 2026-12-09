/* ============================================================
   OCM — Clientes TikTok: quién nos habla por mensaje o comentando
   en un video, qué dijo, cuándo, y si ya le respondimos.
   API: /api/ocm/clientes (API/src/routes/tiktok-clientes.js).
   Solo cuenta a OTRAS personas: los comentarios y mensajes de la
   cuenta de QUBIRA se registran como respuesta, no como contacto.
   Usa las globales de index.html: api, esc, num, ico, kpi, toast,
   estado, repintarSeguro.
   ============================================================ */

const cli = {
  datos: null, cargando: false, clave: '', error: '',
  q: '', filtro: 'todos', tipo: '', estado: '',
  sel: null, ficha: null, cargandoFicha: false,
  respondiendo: null, agregando: false, actualizado: 0,
};
const CLI_ESTADOS = {
  nuevo: ['Nuevo', '#4f46e5', '#eef2ff'],
  en_conversacion: ['En conversación', '#0891b2', '#ecfeff'],
  interesado: ['Interesado', '#d97706', '#fffbeb'],
  cliente: ['Cliente', '#059669', '#ecfdf5'],
  descartado: ['Descartado', '#6b7280', '#f3f4f6'],
};
const CLI_TZ = 'America/Lima';

// ─── Utilidades ─────────────────────────────────────────────────────────────
const cliFecha = s => s ? new Date(s).toLocaleString('es-PE', { timeZone: CLI_TZ, weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—';
function cliHace(s) {
  if (!s) return '';
  const m = Math.round((Date.now() - new Date(s)) / 60000);
  if (m < 1) return 'ahora'; if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60); if (h < 24) return `hace ${h} h`;
  const d = Math.round(h / 24); return d < 30 ? `hace ${d} día${d > 1 ? 's' : ''}` : new Date(s).toLocaleDateString('es-PE', { timeZone: CLI_TZ, day: '2-digit', month: 'short', year: 'numeric' });
}
const cliMin = m => m == null ? '—' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.round(m / 1440)} días`;
// datetime-local se interpreta como hora de Lima (UTC−5, sin horario de verano)
const cliLocalAhora = () => new Date(Date.now() - 5 * 36e5).toISOString().slice(0, 16);
const cliLocalAISO = v => v ? new Date(v + ':00-05:00').toISOString() : null;
const cliChip = e => { const [t, c, b] = CLI_ESTADOS[e] || [e, '#6b7280', '#f3f4f6']; return `<span class="cl-estado" style="color:${c};background:${b}">${t}</span>`; };
const cliIni = c => esc(((c.nombre || c.usuario || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).map(x => x[0]).slice(0, 2).join('') || '?').toUpperCase());
const cliVideos = () => (estado.datos?.videos || []).map(v => ({ id: String(v.video_id), titulo: v.titulo || v.descripcion || 'Video sin título', enlace: v.enlace }));
const cliVideo = id => cliVideos().find(v => v.id === String(id));

// ─── Comentarios nuevos según el contador de TikTok ─────────────────────────
// TikTok (acceso actual) solo entrega cuántos comentarios tiene cada video, no
// quién los escribió. Se avisa cuando el número sube para revisar el video y
// registrar a la persona. La base de cada video se guarda en este navegador.
const CLI_BASE = 'ocm_cl_base_coment';
const cliBase = () => { try { return JSON.parse(localStorage.getItem(CLI_BASE)) || {}; } catch (_) { return {}; } };
const cliGuardarBase = b => { try { localStorage.setItem(CLI_BASE, JSON.stringify(b)); } catch (_) {} };
function cliComentNuevos() {
  const vids = estado.datos?.videos || [], diario = estado.datos?.diario || [], base = cliBase();
  const hace7 = new Date(Date.now() - 5 * 36e5 - 7 * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const v of vids) {
    const id = String(v.video_id), actual = +v.comentarios || 0;
    let b = base[id];
    if (b == null) { // primera vez: lo que llegó en los últimos 7 días
      const previo = diario.filter(d => String(d.video_id) === id && d.fecha <= hace7).sort((a, c) => a.fecha.localeCompare(c.fecha)).at(-1);
      const publicadoReciente = v.publicado_en && new Date(v.publicado_en) > new Date(hace7);
      b = previo ? +previo.comentarios || 0 : publicadoReciente ? 0 : actual;
    }
    if (actual > b) out.push({ id, titulo: v.titulo || 'Video sin título', enlace: v.enlace, portada: v.portada, nuevos: actual - b, total: actual });
  }
  return out.sort((a, c) => c.nuevos - a.nuevos);
}
function cliRevisado(id, cuantos) {
  const b = cliBase(), v = (estado.datos?.videos || []).find(x => String(x.video_id) === String(id));
  if (!v) return;
  const actual = +v.comentarios || 0;
  const pend = cliComentNuevos().find(x => x.id === String(id));
  b[id] = cuantos && pend ? actual - pend.nuevos + cuantos : actual;
  cliGuardarBase(b);
}
function vClientesAviso() {
  const lista = cliComentNuevos();
  if (!lista.length) return '';
  const total = lista.reduce((a, x) => a + x.nuevos, 0);
  return `<section class="card panel cl-nuevos">
    <div class="sec-title"><span>🔔 ${num(total)} comentario(s) nuevo(s) en tus videos</span><small>TikTok solo informa cuántos llegaron, no quién los escribió</small></div>
    <p class="sub" style="margin:-4px 0 10px">Abre el video, mira quién comentó y regístralo. Si fue un comentario o respuesta de la propia cuenta de QUBIRA, pulsa «Ya revisé».</p>
    ${lista.map(x => `<div class="cl-nv">
      ${x.portada ? `<img src="${esc(x.portada)}" alt="" loading="lazy">` : '<span class="cl-nv-ph">🎬</span>'}
      <div class="cl-nv-c"><b title="${esc(x.titulo)}">${esc(x.titulo)}</b><small>+${num(x.nuevos)} nuevo(s) · ${num(x.total)} en total</small></div>
      <div class="cl-nv-acc">
        ${x.enlace ? `<a class="btn btn-sec btn-mini" href="${esc(x.enlace)}" target="_blank" rel="noopener">Ver en TikTok</a>` : ''}
        <button class="btn btn-primary btn-mini" data-cl-nv-reg="${esc(x.id)}">Registrar</button>
        <button class="btn-mini" data-cl-nv-ok="${esc(x.id)}">Ya revisé</button>
      </div></div>`).join('')}
  </section>`;
}

// ─── Datos ──────────────────────────────────────────────────────────────────
function cliClave() { return [cli.q, cli.filtro, cli.tipo, cli.estado].join('|'); }
async function cargarClientes(forzar) {
  const k = cliClave();
  if (cli.cargando || (!forzar && cli.datos && cli.clave === k)) return;
  cli.cargando = true;
  try {
    const q = new URLSearchParams();
    if (cli.q) q.set('q', cli.q);
    if (cli.filtro === 'pendientes') q.set('pendientes', '1');
    if (cli.filtro === 'mios') q.set('mios', '1');
    if (cli.tipo) q.set('tipo', cli.tipo);
    if (cli.estado) q.set('estado', cli.estado);
    cli.datos = await api('/clientes?' + q); cli.clave = k; cli.error = ''; cli.actualizado = Date.now();
  } catch (e) { cli.error = e.message; if (!cli.datos) cli.clave = k; }
  cli.cargando = false;
  cliPill();
  if (cliClave() !== k) return cargarClientes(true); // cambió un filtro mientras cargaba
  if (cli.sel && !cli.ficha) cargarFicha(cli.sel);
  cliRepintar();
}
// Repinta la vista. Si se está escribiendo en el buscador, repinta igual y devuelve el foco y el cursor
function cliRepintar() {
  if (estado.vista !== 'clientes') return;
  const a = document.activeElement;
  if (!a || a.id !== 'cl-q') return repintarSeguro();
  const ini = a.selectionStart, fin = a.selectionEnd, y = window.scrollY;
  pintar(); window.scrollTo(0, y);
  const q = document.getElementById('cl-q');
  if (q) { q.focus(); try { q.setSelectionRange(ini, fin); } catch (_) {} }
}
// Contador del menú: cuántos mensajes o comentarios esperan respuesta
function cliPill() {
  const p = document.getElementById('n-clientes'), n = +(cli.datos?.resumen?.sin_responder || 0) + cliComentNuevos().reduce((a, x) => a + x.nuevos, 0);
  if (!p) return;
  p.hidden = !n; p.textContent = n; p.title = n ? `${n} por atender (sin responder o comentarios nuevos)` : '';
  p.style.background = n ? '#dc2626' : ''; p.style.color = n ? '#fff' : '';
}
// El contador del menú se recalcula cuando TikTok trae números nuevos
setInterval(() => { if (cli.datos) cliPill(); }, 20000);
// Al abrir OCM se carga una vez para mostrar el contador del menú
setTimeout(() => { if (!cli.datos) cargarClientes(); }, 1500);
async function cargarFicha(id, silencioso) {
  if (cli.cargandoFicha) return;
  cli.cargandoFicha = true;
  try { const f = await api('/clientes/' + id); if (cli.sel === id) cli.ficha = f; }
  catch (e) { if (!silencioso) toast(e.message, true); if (cli.sel === id) { cli.sel = null; cli.ficha = null; } }
  cli.cargandoFicha = false;
  cliRepintar();
}
async function cliRecargar() { await cargarClientes(true); if (cli.sel) await cargarFicha(cli.sel, true); }
// Se actualiza solo cada 30 s (no mientras se escribe una respuesta o hay un formulario abierto)
setInterval(() => {
  if (estado.vista !== 'clientes' || document.hidden || cli.respondiendo || cli.agregando || document.querySelector('.cl-modal')) return;
  cliRecargar();
}, 30000);

// ─── Vista ──────────────────────────────────────────────────────────────────
function vClientes() {
  if (!cli.datos || cli.clave !== cliClave()) cargarClientes();
  const d = cli.datos;
  if (!d) return cli.error ? `<div class="aviso err">${esc(cli.error)}</div>` : '<div class="spin"></div>';
  const r = d.resumen || {}, pe = r.por_estado || {}, integ = d.integracion || {};
  const manual = !integ.comentarios && !integ.mensajes;
  const aviso = manual ? `<div class="aviso warn cl-aviso">${ico('i-link', 16)}<div><b>Registro manual por ahora.</b> TikTok aún no aprobó la conexión de QUBIRA con TikTok API for Business: cuando la apruebe, los comentarios y mensajes entrarán solos y podrás responder desde aquí. Mientras tanto, registra a cada persona con <b>+ Registrar contacto</b> y responde desde la app de TikTok.</div></div>` : '';
  const kpis = `<section class="grid g4">
    ${kpi('Contactos', num(r.contactos || 0), `<div class="delta eq">${num(r.nuevos_7d || 0)} nuevos en 7 días</div>`, 'i-users', '#4f46e5')}
    ${kpi('Sin responder', num(r.sin_responder || 0), `<div class="delta ${r.atrasados ? 'down' : 'eq'}">${r.atrasados ? `${num(r.atrasados)} esperan más de 24 h` : 'nadie espera más de 24 h'}</div>`, 'i-inbox', r.sin_responder ? '#dc2626' : '#059669')}
    ${kpi('Tiempo de respuesta', cliMin(r.minutos_respuesta), '<div class="delta eq">promedio de los últimos 30 días</div>', 'i-activity', '#0891b2')}
    ${kpi('Comentarios y mensajes', `${num(r.comentarios || 0)} · ${num(r.mensajes || 0)}`, '<div class="delta eq">solo de otras personas, no de QUBIRA</div>', 'i-msg', '#db2777')}
  </section>`;
  const segs = [['todos', 'Todos'], ['pendientes', `Sin responder${r.sin_responder ? ` <i class="cl-n">${num(r.sin_responder)}</i>` : ''}`], ['mios', 'Asignados a mí']];
  const barra = `<section class="card panel cl-barra">
    <div class="cl-fila">
      <input class="input" id="cl-q" type="search" placeholder="Buscar por usuario, nombre, mensaje o video…" value="${esc(cli.q)}" autocomplete="off">
      <span class="seg">${segs.map(([k, t]) => `<button data-clf="${k}" class="${cli.filtro === k ? 'on' : ''}">${t}</button>`).join('')}</span>
      <span class="seg">${[['', 'Todo'], ['comentario', 'Comentarios'], ['mensaje', 'Mensajes']].map(([k, t]) => `<button data-clt="${k}" class="${cli.tipo === k ? 'on' : ''}">${t}</button>`).join('')}</span>
      <button class="btn btn-primary" id="cl-nuevo">+ Registrar contacto</button>
    </div>
    <div class="cl-estados"><button data-cle="" class="${!cli.estado ? 'on' : ''}">Todos los estados</button>${Object.entries(CLI_ESTADOS).map(([k, [t, c]]) => `<button data-cle="${k}" class="${cli.estado === k ? 'on' : ''}" style="--c:${c}"><i></i>${t} <b>${num(pe[k] || 0)}</b></button>`).join('')}
      <span class="cl-act"><i></i>${cli.actualizado ? 'actualizado ' + cliHace(cli.actualizado) : ''}</span></div>
  </section>`;
  const lista = d.contactos.length ? d.contactos.map(c => {
    const u = c.ultima || {}, atras = c.pendiente_desde && Date.now() - new Date(c.pendiente_desde) > 864e5;
    return `<button class="cl-item${cli.sel === c.id ? ' on' : ''}${c.sin_responder ? ' pend' : ''}" data-cli="${c.id}">
      <span class="cl-av">${cliIni(c)}</span>
      <span class="cl-item-c">
        <span class="cl-item-top"><b>@${esc(c.usuario)}</b>${c.nombre ? `<small>${esc(c.nombre)}</small>` : ''}<em>${cliHace(c.ultimo_contacto || c.creado_en)}</em></span>
        <span class="cl-item-txt">${u.tipo ? `${u.tipo === 'comentario' ? '💬' : '✉️'} ${esc(u.texto || '')}` : '<i>Sin interacciones registradas</i>'}</span>
        <span class="cl-item-pie">${cliChip(c.estado)}${u.tipo === 'comentario' && u.video_titulo ? `<span class="cl-vid" title="${esc(u.video_titulo)}">🎬 ${esc(u.video_titulo)}</span>` : ''}
          ${c.sin_responder ? `<span class="cl-pend${atras ? ' atras' : ''}">${num(c.sin_responder)} sin responder</span>` : '<span class="cl-ok">✓ al día</span>'}</span>
      </span></button>`;
  }).join('') : `<p class="vacio">${cli.q || cli.filtro !== 'todos' || cli.tipo || cli.estado ? 'Nadie coincide con el filtro.' : 'Aún no hay contactos. Registra a la primera persona que te escribió o comentó.'}</p>`;
  const videos = (d.videos || []).length ? `<section class="card panel"><div class="sec-title">Videos donde más nos hablan <small>comentarios de otras personas</small></div>
    <div class="st-lista">${d.videos.map(v => `<div class="cl-vfila"><span class="tt" title="${esc(v.titulo || v.video_id)}">${esc(v.titulo || v.video_id)}</span><b>${num(v.comentarios)}</b><small>${num(v.personas)} persona(s)${v.sin_responder ? ` · <span style="color:var(--err)">${num(v.sin_responder)} sin responder</span>` : ''}</small></div>`).join('')}</div></section>` : '';
  return `${aviso}${vClientesAviso()}${kpis}${barra}
    <section class="cl-cols">
      <div class="card cl-lista"><div class="cl-lista-tit">${num(d.contactos.length)} contacto(s)</div>${lista}</div>
      <div class="cl-detalle" id="cl-detalle">${vClienteFicha()}</div>
    </section>${videos}`;
}

function vClienteFicha() {
  if (!cli.sel) return `<div class="card panel cl-vacio">${ico('i-users', 34)}<b>Elige un contacto</b><p>Verás todo lo que nos dijo, en qué video, cuándo, y si ya le respondimos.</p></div>`;
  if (!cli.ficha) return '<div class="card panel"><div class="spin"></div></div>';
  const { contacto: c, interacciones: lista } = cli.ficha;
  const perfil = c.perfil_url || `https://www.tiktok.com/@${c.usuario}`;
  const items = lista.length ? lista.map(i => {
    const v = i.tipo === 'comentario' ? cliVideo(i.video_id) : null;
    const editando = cli.respondiendo === i.id;
    return `<article class="cl-int ${i.respondido ? 'resp' : 'pend'}">
      <header><span class="cl-tipo ${i.tipo}">${i.tipo === 'comentario' ? '💬 Comentario' : '✉️ Mensaje directo'}</span>
        <time title="${esc(cliFecha(i.fecha))}">${esc(cliFecha(i.fecha))}</time></header>
      ${i.tipo === 'comentario' ? `<div class="cl-int-vid">🎬 En el video: ${v?.enlace ? `<a href="${esc(v.enlace)}" target="_blank" rel="noopener">${esc(i.video_titulo || v.titulo)}</a>` : `<b>${esc(i.video_titulo || 'video no indicado')}</b>`}</div>` : ''}
      <p class="cl-int-txt">${esc(i.texto)}</p>
      ${i.respondido ? `<div class="cl-int-resp"><b>✓ Respondido ${i.respondido_via === 'pagina' ? 'desde esta página' : 'desde TikTok'}</b> · ${esc(cliFecha(i.respondido_en))}${i.respondido_por_nombre ? ` · ${esc(i.respondido_por_nombre)}` : ''}${i.respuesta ? `<p>${esc(i.respuesta)}</p>` : ''}</div>`
        : `<div class="cl-int-pend">⏳ Sin responder · espera desde ${esc(cliHace(i.fecha))}</div>`}
      ${editando ? `<div class="cl-resp-form">
          <textarea class="input" id="cl-resp-txt" rows="3" maxlength="2000" placeholder="Escribe la respuesta de QUBIRA…">${esc(i.respuesta || '')}</textarea>
          <div class="cl-resp-acc">
            <button class="btn btn-primary" data-cl-enviar="${i.id}">Responder desde aquí</button>
            <button class="btn btn-sec" data-cl-copiar="${i.id}" data-url="${esc(i.tipo === 'comentario' && v?.enlace ? v.enlace : i.tipo === 'mensaje' ? 'https://www.tiktok.com/messages' : perfil)}">Copiar y abrir TikTok</button>
            <button class="btn btn-sec" data-cl-marcar="${i.id}">Ya respondí en TikTok</button>
            <button class="btn" data-cl-cancelar>Cancelar</button>
          </div>
          <small class="sub">«Responder desde aquí» se activa cuando TikTok apruebe la conexión. Mientras tanto, copia el texto, respóndelo en TikTok y queda marcado como respondido.</small>
        </div>` : `<div class="cl-int-acc">
          ${i.respondido ? `<button class="btn-mini" data-cl-pend="${i.id}">Volver a pendiente</button>` : `<button class="btn btn-primary btn-mini" data-cl-responder="${i.id}">Responder</button>`}
          <button class="btn-mini" data-cl-borrar-int="${i.id}" title="Borrar este registro">Borrar</button>
        </div>`}
    </article>`;
  }).join('') : '<p class="vacio">Sin interacciones registradas.</p>';
  return `<div class="card panel cl-ficha">
    <div class="cl-ficha-top">
      <span class="cl-av grande">${cliIni(c)}</span>
      <div class="cl-ficha-id"><a href="${esc(perfil)}" target="_blank" rel="noopener"><b>@${esc(c.usuario)}</b></a>
        <input class="cl-nombre" id="cl-nombre" value="${esc(c.nombre || '')}" placeholder="Nombre (opcional)" maxlength="120">
        <small class="sub">Primer contacto ${esc(cliHace(c.primer_contacto || c.creado_en))} · ${num(c.comentarios)} comentario(s) · ${num(c.mensajes)} mensaje(s)</small></div>
      <button class="modal-x cl-cerrar" data-cl-cerrar aria-label="Cerrar">×</button>
    </div>
    <div class="cl-ficha-meta">
      <label>Estado <select id="cl-estado">${Object.entries(CLI_ESTADOS).map(([k, [t]]) => `<option value="${k}"${c.estado === k ? ' selected' : ''}>${t}</option>`).join('')}</select></label>
      <label>Responsable <span class="cl-resp">${c.responsable ? esc(c.responsable) : '<i>sin asignar</i>'}
        <button class="btn-mini" data-cl-asignar="${c.responsable_id ? '' : 'yo'}">${c.responsable_id ? 'Quitar' : 'Asignarme'}</button></span></label>
    </div>
    <label class="cl-notas">Notas internas<textarea id="cl-notas" class="input" rows="2" maxlength="4000" placeholder="Qué necesita, presupuesto, próximos pasos…">${esc(c.notas || '')}</textarea></label>
    <div class="cl-ficha-acc"><button class="btn btn-sec btn-mini" id="cl-agregar">+ Agregar comentario o mensaje</button></div>
    <div class="cl-hist">${items}</div>
    <div class="cl-ficha-pie"><button class="btn-mini cl-eliminar" data-cl-eliminar="${c.id}">Eliminar contacto y su historial</button>
      <small class="sub">Úsalo si la persona pide que borremos sus datos (Ley N.° 29733). Queda registrado en la bitácora.</small></div>
  </div>`;
}

// ─── Formulario de registro (modal fuera de #app: el refresco no lo borra) ──
function cliModal(contacto, videoInicial) {
  cli.agregando = true;
  const videos = cliVideos();
  const m = document.createElement('div');
  m.className = 'modal-fondo cl-modal';
  m.innerHTML = `<form class="card modal-ficha cl-form" autocomplete="off">
    <button type="button" class="modal-x" data-cerrar aria-label="Cerrar">×</button>
    <h3>${contacto ? `Nueva interacción de @${esc(contacto.usuario)}` : 'Registrar contacto de TikTok'}</h3>
    <p class="sub">Registra solo lo que escribió otra persona. Lo que responde QUBIRA se marca como respuesta.</p>
    ${contacto ? '' : `<div class="cl-form-2">
      <label>Usuario de TikTok *<input class="input" name="usuario" required maxlength="25" placeholder="@usuario"></label>
      <label>Nombre <small>(opcional)</small><input class="input" name="nombre" maxlength="120" placeholder="Como aparece en su perfil"></label>
    </div>`}
    <label>¿Cómo nos habló? *</label>
    <div class="seg cl-form-tipo"><button type="button" data-t="comentario" class="on">💬 Comentó en un video</button><button type="button" data-t="mensaje">✉️ Mensaje directo</button></div>
    <label class="cl-f-video">Video *<select class="input" name="video">${videos.length ? videos.map(v => `<option value="${esc(v.id)}"${videoInicial && v.id === String(videoInicial) ? ' selected' : ''}>${esc(v.titulo.slice(0, 90))}</option>`).join('') : '<option value="">(No hay videos sincronizados)</option>'}</select></label>
    <label>¿Qué dijo? *<textarea class="input" name="texto" rows="3" required maxlength="2000" placeholder="Copia aquí su comentario o mensaje"></textarea></label>
    <label>Fecha y hora (hora de Perú) *<input class="input" type="datetime-local" name="fecha" required value="${cliLocalAhora()}" max="${cliLocalAhora()}"></label>
    <label class="cl-check"><input type="checkbox" name="respondido"> Ya le respondimos</label>
    <div class="cl-f-resp" hidden>
      <label>¿Qué le respondimos? <small>(opcional)</small><textarea class="input" name="respuesta" rows="2" maxlength="2000"></textarea></label>
      <label>¿Cuándo? <input class="input" type="datetime-local" name="respondido_en" value="${cliLocalAhora()}" max="${cliLocalAhora()}"></label>
    </div>
    ${contacto ? '' : `<label>Estado<select class="input" name="estado">${Object.entries(CLI_ESTADOS).map(([k, [t]]) => `<option value="${k}">${t}</option>`).join('')}</select></label>`}
    <p class="cl-priv">🔒 Son datos personales: úsalos solo para atender a la persona. Se guardan con bitácora y se borran tras 24 meses sin actividad, salvo clientes.</p>
    <div class="cl-form-acc"><button type="button" class="btn btn-sec" data-cerrar>Cancelar</button><button class="btn btn-primary" type="submit">Guardar</button></div>
  </form>`;
  document.body.appendChild(m);
  const f = m.querySelector('form');
  let tipo = 'comentario';
  const cerrar = () => { m.remove(); cli.agregando = false; };
  m.addEventListener('click', e => { if (e.target === m || e.target.closest('[data-cerrar]')) cerrar(); });
  m.querySelectorAll('.cl-form-tipo button').forEach(b => b.onclick = () => {
    tipo = b.dataset.t; m.querySelectorAll('.cl-form-tipo button').forEach(x => x.classList.toggle('on', x === b));
    m.querySelector('.cl-f-video').hidden = tipo !== 'comentario';
  });
  f.respondido.onchange = () => { m.querySelector('.cl-f-resp').hidden = !f.respondido.checked; };
  (f.usuario || f.texto).focus();
  f.onsubmit = async e => {
    e.preventDefault();
    const btn = f.querySelector('[type=submit]'); btn.disabled = true;
    const v = videos.find(x => x.id === f.video.value);
    if (tipo === 'comentario' && !v) { toast('Elige el video donde comentó', true); btn.disabled = false; return; }
    const inter = {
      tipo, texto: f.texto.value, fecha: cliLocalAISO(f.fecha.value),
      video_id: tipo === 'comentario' ? v.id : null, video_titulo: tipo === 'comentario' ? v.titulo : null,
      respondido: f.respondido.checked, respondido_via: 'tiktok', respuesta: f.respuesta.value, respondido_en: cliLocalAISO(f.respondido_en.value),
    };
    try {
      if (contacto) {
        await api(`/clientes/${contacto.id}/interacciones`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(inter) });
        toast('Interacción registrada');
      } else {
        const r = await api('/clientes', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario: f.usuario.value, nombre: f.nombre.value, estado: f.estado.value, interaccion: inter }) });
        toast(r.existia ? 'Ese usuario ya estaba registrado: se agregó a su historial' : 'Contacto registrado');
        cli.sel = r.id; cli.ficha = null;
      }
      if (tipo === 'comentario' && videoInicial && v.id === String(videoInicial)) cliRevisado(v.id, 1);
      cerrar(); cliRecargar();
    } catch (err) { toast(err.message, true); btn.disabled = false; }
  };
}

// ─── Acciones ───────────────────────────────────────────────────────────────
const cliJSON = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
async function cliGuardar(cambios) {
  try { await api('/clientes/' + cli.sel, cliJSON('PATCH', cambios)); cliRecargar(); }
  catch (e) { toast(e.message, true); }
}
async function cliMarcar(iid, respondido, respuesta) {
  await api('/clientes/interacciones/' + iid, cliJSON('PATCH', { respondido, respondido_via: 'tiktok', respuesta }));
  cli.respondiendo = null; await cliRecargar();
}

function enlazarClientes() {
  if (estado.vista !== 'clientes') return;
  const q = document.getElementById('cl-q');
  if (q) { let t; q.oninput = () => { clearTimeout(t); t = setTimeout(() => { cli.q = q.value.trim(); cargarClientes(true); }, 350); }; }
  document.querySelectorAll('[data-clf]').forEach(b => b.onclick = () => { cli.filtro = b.dataset.clf; repintarSeguro(); });
  document.querySelectorAll('[data-clt]').forEach(b => b.onclick = () => { cli.tipo = b.dataset.clt; repintarSeguro(); });
  document.querySelectorAll('[data-cle]').forEach(b => b.onclick = () => { cli.estado = b.dataset.cle; repintarSeguro(); });
  document.getElementById('cl-nuevo')?.addEventListener('click', () => cliModal(null));
  document.querySelectorAll('[data-cl-nv-reg]').forEach(b => b.onclick = () => cliModal(null, b.dataset.clNvReg));
  document.querySelectorAll('[data-cl-nv-ok]').forEach(b => b.onclick = () => { cliRevisado(b.dataset.clNvOk); cliPill(); repintarSeguro(); });
  document.querySelectorAll('[data-cli]').forEach(b => b.onclick = () => {
    const id = +b.dataset.cli; if (cli.sel === id) return;
    cli.sel = id; cli.ficha = null; cli.respondiendo = null; repintarSeguro(); cargarFicha(id);
    if (innerWidth < 1000) setTimeout(() => document.getElementById('cl-detalle')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60);
  });
  const det = document.getElementById('cl-detalle');
  if (!det || !cli.ficha) return;
  const c = cli.ficha.contacto;
  det.querySelector('[data-cl-cerrar]')?.addEventListener('click', () => { cli.sel = null; cli.ficha = null; repintarSeguro(); });
  det.querySelector('#cl-estado').onchange = e => cliGuardar({ estado: e.target.value });
  const nombre = det.querySelector('#cl-nombre');
  nombre.onchange = () => cliGuardar({ nombre: nombre.value });
  const notas = det.querySelector('#cl-notas');
  notas.onchange = () => { cliGuardar({ notas: notas.value }); toast('Notas guardadas'); };
  det.querySelector('[data-cl-asignar]').onclick = e => cliGuardar({ responsable: e.currentTarget.dataset.clAsignar || null });
  det.querySelector('#cl-agregar').onclick = () => cliModal(c);
  det.querySelectorAll('[data-cl-responder]').forEach(b => b.onclick = () => { cli.respondiendo = +b.dataset.clResponder; repintarSeguro(); setTimeout(() => document.getElementById('cl-resp-txt')?.focus(), 30); });
  det.querySelector('[data-cl-cancelar]')?.addEventListener('click', () => { cli.respondiendo = null; repintarSeguro(); });
  det.querySelectorAll('[data-cl-pend]').forEach(b => b.onclick = () => cliMarcar(+b.dataset.clPend, false).catch(e => toast(e.message, true)));
  const txt = () => (document.getElementById('cl-resp-txt')?.value || '').trim();
  det.querySelector('[data-cl-enviar]')?.addEventListener('click', async e => {
    const iid = +e.currentTarget.dataset.clEnviar;
    if (!txt()) return toast('Escribe la respuesta', true);
    try { await api(`/clientes/interacciones/${iid}/responder`, cliJSON('POST', { texto: txt() })); toast('Respuesta enviada'); cli.respondiendo = null; cliRecargar(); }
    catch (err) { toast(err.message, true); }
  });
  det.querySelector('[data-cl-copiar]')?.addEventListener('click', async e => {
    const b = e.currentTarget, iid = +b.dataset.clCopiar, t = txt();
    if (!t) return toast('Escribe la respuesta para copiarla', true);
    try { await navigator.clipboard.writeText(t); } catch (_) {}
    window.open(b.dataset.url, '_blank', 'noopener');
    try { await cliMarcar(iid, true, t); toast('Respuesta copiada. Pégala en TikTok: quedó marcada como respondida'); } catch (err) { toast(err.message, true); }
  });
  det.querySelector('[data-cl-marcar]')?.addEventListener('click', e => cliMarcar(+e.currentTarget.dataset.clMarcar, true, txt() || null).then(() => toast('Marcado como respondido')).catch(err => toast(err.message, true)));
  det.querySelectorAll('[data-cl-borrar-int]').forEach(b => b.onclick = async () => {
    if (!confirm('¿Borrar este registro? Úsalo solo si se registró por error.')) return;
    try { await api('/clientes/interacciones/' + b.dataset.clBorrarInt, { method: 'DELETE' }); cliRecargar(); } catch (e) { toast(e.message, true); }
  });
  det.querySelector('[data-cl-eliminar]').onclick = async () => {
    const motivo = prompt(`Se borrará @${c.usuario} y todo su historial. No se puede deshacer.\n\nEscribe el motivo (por ejemplo: «La persona pidió borrar sus datos»):`);
    if (motivo == null) return;
    try { await api('/clientes/' + c.id, cliJSON('DELETE', { motivo })); toast('Contacto eliminado'); cli.sel = null; cli.ficha = null; cliRecargar(); }
    catch (e) { toast(e.message, true); }
  };
}

// ─── Estilos del módulo ─────────────────────────────────────────────────────
(function cliEstilos() {
  const st = document.createElement('style');
  st.textContent = `
  .cl-nuevos { margin-bottom: 16px; border: 1px solid #fbcfe8; background: linear-gradient(180deg, #fff7fb, #fff); }
  .cl-nv { display: flex; align-items: center; gap: 12px; padding: 9px 0; border-top: 1px solid #fce7f3; }
  .cl-nv img, .cl-nv-ph { width: 40px; height: 54px; border-radius: 8px; object-fit: cover; flex: none; background: #f3f4f6; display: grid; place-items: center; }
  .cl-nv-c { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; } .cl-nv-c b { font-size: 13px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .cl-nv-c small { color: #be185d; font-weight: 700; font-size: 12px; }
  .cl-nv-acc { display: flex; gap: 6px; flex-wrap: wrap; justify-content: flex-end; }
  @media (max-width: 560px) { .cl-nv { flex-wrap: wrap; } .cl-nv-acc { width: 100%; } }
  .cl-aviso { display: flex; gap: 10px; align-items: flex-start; line-height: 1.45; } .cl-aviso .icon { flex: none; margin-top: 2px; }
  .cl-barra { margin-bottom: 16px; position: sticky; top: var(--topbar-h, 64px); z-index: 14; background: rgba(255,255,255,.97); backdrop-filter: blur(10px); }
  .cl-fila { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; } .cl-fila .input { min-width: 240px; }
  .cl-n { font-style: normal; background: var(--err); color: #fff; border-radius: 99px; padding: 0 6px; font-size: 10.5px; margin-left: 4px; }
  .cl-estados { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 10px; align-items: center; }
  .cl-estados button { border: 1px solid var(--border); background: #fff; border-radius: 99px; padding: 4px 11px; font-size: 12px; font-weight: 600; color: var(--muted); display: inline-flex; align-items: center; gap: 6px; }
  .cl-estados button i { width: 7px; height: 7px; border-radius: 50%; background: var(--c, #9ca3af); } .cl-estados button b { color: var(--text); }
  .cl-estados button.on { border-color: var(--c, #111827); color: var(--text); box-shadow: inset 0 0 0 1px var(--c, #111827); }
  .cl-act { margin-left: auto; font-size: 11.5px; color: var(--ok); font-weight: 600; display: inline-flex; align-items: center; gap: 6px; } .cl-act i { width: 7px; height: 7px; border-radius: 50%; background: #10b981; }
  .cl-cols { display: grid; grid-template-columns: minmax(300px, 400px) 1fr; gap: 16px; margin-bottom: 16px; align-items: start; }
  .cl-lista { padding: 6px; max-height: calc(100vh - var(--topbar-h, 64px) - 150px); overflow-y: auto; position: sticky; top: calc(var(--topbar-h, 64px) + 130px); }
  .cl-lista-tit { font-size: 11.5px; font-weight: 700; color: var(--muted); padding: 8px 10px 4px; text-transform: uppercase; letter-spacing: .03em; }
  .cl-item { display: flex; gap: 10px; width: 100%; text-align: left; padding: 10px; border-radius: 12px; border: 1px solid transparent; }
  .cl-item:hover { background: #f9fafb; } .cl-item.on { background: #fdf2f8; border-color: #fbcfe8; }
  .cl-item.pend .cl-av { box-shadow: 0 0 0 2px #fff, 0 0 0 4px #f87171; }
  .cl-av { flex: none; width: 38px; height: 38px; border-radius: 50%; background: linear-gradient(135deg, #db2777, #7c3aed); color: #fff; display: grid; place-items: center; font-weight: 800; font-size: 13px; }
  .cl-av.grande { width: 52px; height: 52px; font-size: 17px; }
  .cl-item-c { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .cl-item-top { display: flex; align-items: baseline; gap: 6px; min-width: 0; } .cl-item-top b { font-size: 13.5px; } .cl-item-top small { color: var(--muted); font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cl-item-top em { margin-left: auto; font-style: normal; font-size: 11px; color: var(--muted); white-space: nowrap; }
  .cl-item-txt { font-size: 12.5px; color: #374151; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cl-item-pie { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; font-size: 11px; }
  .cl-estado { font-size: 10.5px; font-weight: 700; padding: 2px 8px; border-radius: 99px; }
  .cl-vid { color: var(--muted); max-width: 150px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .cl-pend { color: #b45309; font-weight: 700; } .cl-pend.atras { color: var(--err); } .cl-ok { color: var(--ok); font-weight: 600; }
  .cl-vacio { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; padding: 48px 20px; color: var(--muted); } .cl-vacio b { color: var(--text); }
  .cl-ficha-top { display: flex; gap: 12px; align-items: center; position: relative; padding-right: 30px; }
  .cl-ficha-id { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; } .cl-ficha-id a b { font-size: 16px; color: var(--text); }
  .cl-nombre { border: 0; border-bottom: 1px dashed transparent; font: inherit; font-size: 13px; padding: 1px 0; max-width: 320px; background: transparent; } .cl-nombre:hover, .cl-nombre:focus { border-bottom-color: var(--border); outline: none; }
  .cl-cerrar { top: -4px; right: 0; }
  .cl-ficha-meta { display: flex; flex-wrap: wrap; gap: 16px; margin: 14px 0 10px; font-size: 12px; color: var(--muted); font-weight: 600; }
  .cl-ficha-meta label { display: flex; flex-direction: column; gap: 4px; } .cl-ficha-meta select { border: 1px solid var(--border); border-radius: 9px; padding: 6px 10px; font: inherit; font-size: 13px; color: var(--text); background: #fff; }
  .cl-resp { display: flex; align-items: center; gap: 8px; color: var(--text); font-size: 13px; font-weight: 500; min-height: 31px; }
  .cl-notas { display: flex; flex-direction: column; gap: 4px; font-size: 12px; color: var(--muted); font-weight: 600; } .cl-notas textarea { font-weight: 400; color: var(--text); resize: vertical; }
  .cl-ficha-acc { margin: 12px 0 4px; }
  .btn-mini { font-size: 12px; font-weight: 600; padding: 5px 10px; border-radius: 8px; border: 1px solid var(--border); background: #fff; color: #374151; } .btn-mini:hover { background: #f9fafb; }
  .btn.btn-mini { padding: 5px 11px; font-size: 12px; } .btn-primary.btn-mini { background: var(--primary); border-color: transparent; color: #fff; } .btn-primary.btn-mini:hover { background: var(--primary-dark); }
  .cl-hist { display: flex; flex-direction: column; gap: 10px; margin-top: 10px; }
  .cl-int { border: 1px solid var(--border); border-left: 4px solid #f59e0b; border-radius: 12px; padding: 12px 14px; background: #fff; }
  .cl-int.resp { border-left-color: #10b981; } .cl-int header { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 12px; }
  .cl-tipo { font-weight: 700; } .cl-tipo.comentario { color: #db2777; } .cl-tipo.mensaje { color: #0891b2; } .cl-int time { color: var(--muted); }
  .cl-int-vid { font-size: 12px; color: var(--muted); margin-top: 4px; } .cl-int-vid a { color: var(--text); font-weight: 600; }
  .cl-int-txt { margin: 8px 0; font-size: 14px; line-height: 1.5; white-space: pre-wrap; word-break: break-word; }
  .cl-int-resp { background: #ecfdf5; color: #065f46; border-radius: 9px; padding: 8px 10px; font-size: 12px; } .cl-int-resp p { margin-top: 4px; color: #064e3b; font-size: 13px; white-space: pre-wrap; }
  .cl-int-pend { background: #fffbeb; color: #92400e; border-radius: 9px; padding: 7px 10px; font-size: 12px; font-weight: 600; }
  .cl-int-acc { display: flex; gap: 6px; margin-top: 10px; justify-content: flex-end; }
  .cl-resp-form { margin-top: 10px; display: flex; flex-direction: column; gap: 8px; } .cl-resp-form textarea { min-width: 0; resize: vertical; }
  .cl-resp-acc { display: flex; flex-wrap: wrap; gap: 8px; } .cl-resp-form small { font-size: 11.5px; }
  .cl-ficha-pie { margin-top: 18px; padding-top: 12px; border-top: 1px solid #f3f4f6; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .cl-eliminar { color: var(--err); border-color: #fecaca; }
  .cl-vfila { display: grid; grid-template-columns: 1fr auto auto; gap: 12px; align-items: center; padding: 7px 0; border-bottom: 1px solid #f3f4f6; font-size: 13px; } .cl-vfila small { color: var(--muted); font-size: 12px; }
  .cl-form { display: flex; flex-direction: column; gap: 10px; width: min(560px, 100%); } .cl-form h3 { font-size: 17px; }
  .cl-form label { display: flex; flex-direction: column; gap: 5px; font-size: 12.5px; font-weight: 600; color: #374151; } .cl-form label small { color: var(--muted); font-weight: 400; }
  .cl-form .input { min-width: 0; } .cl-form-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .cl-form-tipo { align-self: flex-start; } .cl-form-tipo button { padding: 7px 12px; font-size: 12.5px; }
  .cl-check { flex-direction: row !important; align-items: center; gap: 8px !important; } .cl-check input { width: 16px; height: 16px; accent-color: var(--primary); }
  .cl-f-resp { display: flex; flex-direction: column; gap: 10px; padding: 10px; border-radius: 10px; background: #f9fafb; }
  .cl-priv { font-size: 11.5px; color: var(--muted); background: #f9fafb; border-radius: 9px; padding: 8px 10px; }
  .cl-form-acc { display: flex; justify-content: flex-end; gap: 8px; }
  @media (max-width: 1000px) { .cl-cols { grid-template-columns: 1fr; } .cl-lista { position: static; max-height: 420px; } .cl-barra { position: static; } }
  @media (max-width: 560px) { .cl-form-2 { grid-template-columns: 1fr; } .cl-fila .input { min-width: 0; flex-basis: 100%; } }
  `;
  document.head.appendChild(st);
})();
