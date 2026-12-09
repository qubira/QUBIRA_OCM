/* ============================================================
   OCM — Sitios web de clientes: visitas, tiempo, interacción y
   conexiones por hora / día / mes. Datos del contador central
   (/api/ocm/sitios). Usa las constantes globales de index.html.
   ============================================================ */

const sit = { sitio: '', rango: 'hoy', fecha: '', datos: null, cargando: false, clave: '', metrica: 'vistas', actualizado: 0, pendiente: false };

function claveSit() { return `${sit.sitio}|${sit.rango}|${sit.fecha}|${sit.mes || ''}|${sit.anio || ''}`; }
async function cargarSitios(forzar) {
  const k = claveSit();
  if (sit.cargando || (!forzar && sit.datos && sit.clave === k)) return;
  sit.cargando = true;
  try {
    const q = new URLSearchParams({ rango: sit.rango });
    if (sit.sitio) q.set('sitio', sit.sitio);
    if (sit.rango === 'dia') q.set('fecha', sit.fecha || hoyLima());
    if (sit.rango === 'calendario') {
      if (sit.mes) q.set('mes', sit.mes);
      if (sit.anio) q.set('anio', sit.anio);
    }
    const datos = await api('/sitios/resumen?' + q);
    if (q.get('rango') === 'calendario' && !Array.isArray(datos.anios)) {
      throw new Error('El filtro Mes/Año de Sitios requiere actualizar el servidor.');
    }
    if (claveSit() === k) { sit.datos = datos; sit.clave = k; sit.actualizado = Date.now(); }
  } catch (e) { if (!forzar || !sit.datos || sit.datos.error) { sit.datos = { error: e.message }; sit.clave = k; } }
  sit.cargando = false;
  if (estado.vista !== 'sitios') return;
  if (claveSit() !== k) return cargarSitios();
  // Si el mouse está sobre el gráfico se espera a que salga, para no cerrar el detalle que se está leyendo
  if (document.querySelector('.st-graf:hover')) { sit.pendiente = true; return; }
  repintarSeguro();
}
/* Actualización automática: cada 15 s con la pestaña visible, y al volver a la pestaña.
   No hace falta recargar la página: solo se repinta la vista conservando la posición. */
const SIT_REFRESCO = 15000;
setInterval(() => { if (estado.vista === 'sitios' && !document.hidden) cargarSitios(true); }, SIT_REFRESCO);
document.addEventListener('visibilitychange', () => { if (!document.hidden && estado.vista === 'sitios' && Date.now() - sit.actualizado > 5000) cargarSitios(true); });
// Texto «actualizado hace…» que avanza solo
setInterval(() => { const el = document.getElementById('st-act'); if (el) el.textContent = textoActualizado(); }, 1000);
function textoActualizado() {
  if (!sit.actualizado) return 'En vivo';
  const seg = Math.floor((Date.now() - sit.actualizado) / 1000);
  return 'En vivo · ' + (seg < 5 ? 'actualizado ahora' : seg < 60 ? `hace ${seg} s` : `hace ${Math.floor(seg / 60)} min`);
}

const dur = s => { s = Math.round(+s || 0); return s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor(s % 3600 / 60)} min`; };

/* Métricas que puede mostrar el gráfico de la serie (una sola a la vez, para que se lea claro) */
const SIT_METRICAS = {
  vistas: { t: 'Páginas vistas', c: '#6366f1', v: f => +f.vistas, fmt: v => num(v) },
  visitantes: { t: 'Visitas', c: '#0891b2', v: f => +f.visitantes, fmt: v => num(v) },
  segundos: { t: 'Tiempo activo', c: '#059669', v: f => +f.segundos, fmt: v => dur(v) },
  clics: { t: 'Clics', c: '#db2777', v: f => +f.clics, fmt: v => num(v) },
};

function barrasSerie(serie, rango) {
  if (!serie.length) return '<p class="vacio">Sin visitas en este periodo.</p>';
  const porHora = rango === 'hoy' || rango === 'dia';
  const mensual = rango === '365' || (rango === 'calendario' && !sit.mes);
  let filas = serie;
  if (porHora) { const m = Object.fromEntries(serie.map(x => [x.t, x])); filas = Array.from({ length: 24 }, (_, h) => { const t = String(h).padStart(2, '0') + ':00'; return m[t] || { t, vistas: 0, visitantes: 0, anonimas: 0, segundos: 0, clics: 0 }; }); }
  const M = SIT_METRICAS[sit.metrica] || SIT_METRICAS.vistas;
  const horaAct = rango === 'hoy' ? new Date(Date.now() - 5 * 36e5).getUTCHours() : 99;
  const W = 760, H = 260, IZQ = 40, DER = 8, ABA = 28, ARR = 22, n = filas.length, an = (W - IZQ - DER) / n, alto = H - ABA - ARR;
  const vals = filas.map(M.v);
  const max = Math.max(1, ...vals);
  // Escala con pasos redondos (en minutos si es tiempo)
  const base = sit.metrica === 'segundos' && max >= 120 ? 60 : 1;
  const paso = Math.max(1, Math.ceil(max / base / 4)) * base, tope = paso * 4;
  const y = v => H - ABA - v / tope * alto;
  const et = t => porHora ? t.slice(0, 2) + 'h'
    : t.length === 7 ? new Date(t + '-15T12:00:00').toLocaleDateString('es-PE', { month: 'short' }) + (rango === 'calendario' ? ' ' + t.slice(0, 4) : '')
    : fdia(t) + (rango === 'calendario' && !sit.anio ? ' ' + t.slice(0, 4) : '');
  const etLarga = t => porHora ? `${t} - ${String((+t.slice(0, 2) + 1) % 24).padStart(2, '0')}:00` : t.length === 7 ? new Date(t + '-15T12:00:00').toLocaleDateString('es-PE', { month: 'long', year: 'numeric' }) : et(t);
  const cada = porHora ? 1 : Math.max(1, Math.ceil(n / 15));
  const etEje = v => sit.metrica === 'segundos' ? (v >= 60 ? Math.round(v / 60) + ' min' : v + ' s') : num(v);
  const guias = [0, 1, 2, 3, 4].map(i => `<line x1="${IZQ}" x2="${W - DER}" y1="${y(i * paso)}" y2="${y(i * paso)}" stroke="${i ? '#f1f5f9' : '#e5e7eb'}"/><text x="${IZQ - 6}" y="${y(i * paso) + 3.5}" font-size="9.5" fill="#9ca3af" text-anchor="end">${etEje(i * paso)}</text>`).join('');
  const primerFuturo = porHora ? horaAct + 1 : n;
  const futuro = primerFuturo < n ? `<rect x="${IZQ + primerFuturo * an}" y="${ARR}" width="${(n - primerFuturo) * an}" height="${alto}" fill="#f9fafb"/>
    <text x="${IZQ + (primerFuturo + n) / 2 * an}" y="${ARR + 14}" font-size="9.5" fill="#cbd5e1" text-anchor="middle">${n - primerFuturo > 2 ? 'aún no llega' : ''}</text>` : '';
  const barras = filas.map((f, i) => {
    const x = IZQ + i * an, v = vals[i], ahora = porHora && i === horaAct;
    const h = v ? Math.max(3, v / tope * alto) : 0;
    const etq = v && n <= 31 ? `<text x="${x + an / 2}" y="${H - ABA - h - 5}" font-size="${n > 24 ? 8.5 : 10}" font-weight="800" fill="${M.c}" text-anchor="middle">${sit.metrica === 'segundos' ? etEje(v) : num(v)}</text>` : '';
    return `<rect x="${x + an * .16}" y="${H - ABA - h}" width="${an * .68}" height="${h}" rx="3" fill="${M.c}" opacity="${ahora ? 1 : .78}"/>${etq}
      ${i % cada === 0 || i === n - 1 ? `<text x="${x + an / 2}" y="${H - 10}" font-size="9" font-weight="${ahora ? 800 : 400}" fill="${ahora ? '#111827' : i >= primerFuturo ? '#d1d5db' : '#6b7280'}" text-anchor="middle">${ahora ? 'ahora' : et(f.t)}</text>` : ''}
      <rect x="${x}" y="${ARR}" width="${an}" height="${alto + ABA}" class="g-zona" data-i="${i}"/>`;
  }).join('');
  // Datos para la tarjeta de detalle al pasar el mouse
  sit.filasGraf = filas.map(f => ({ t: etLarga(f.t), vistas: +f.vistas, visitas: +f.visitantes, anon: +f.anonimas || 0, seg: +f.segundos, clics: +f.clics }));
  const conDatos = filas.filter(f => +f.vistas || +f.visitantes || +f.segundos || +f.clics);
  const tot = conDatos.reduce((a, f) => ({ v: a.v + +f.vistas, u: a.u + +f.visitantes, s: a.s + +f.segundos, c: a.c + +f.clics }), { v: 0, u: 0, s: 0, c: 0 });
  const pico = conDatos.reduce((a, f) => (M.v(f) > (a ? M.v(a) : 0) ? f : a), null);
  const selector = `<span class="seg st-metrica">${Object.entries(SIT_METRICAS).map(([k, m]) => `<button data-sm="${k}" class="${sit.metrica === k ? 'on' : ''}"><i style="background:${m.c}"></i>${m.t}</button>`).join('')}</span>`;
  const resumen = `<div class="st-graf-res"><span><small>Total ${M.t.toLowerCase()}</small><b style="color:${M.c}">${M.fmt(vals.reduce((a, v) => a + v, 0))}</b></span>
    ${pico ? `<span><small>${porHora ? 'Hora' : mensual ? 'Mes' : 'Día'} con más ${M.t.toLowerCase()}</small><b>${esc(etLarga(pico.t))}</b></span>` : ''}${selector}</div>`;
  const tabla = conDatos.length ? `<div class="scroll" style="margin-top:12px"><table class="st-serie"><thead><tr><th>${porHora ? 'Hora' : mensual ? 'Mes' : 'Día'}</th><th>Visitas</th><th>Páginas vistas</th><th>Páginas por visita</th><th>Tiempo activo</th><th>Tiempo por visita</th><th>Clics</th></tr></thead><tbody>
    ${[...conDatos].reverse().map(f => `<tr class="${f === pico ? 'st-pico' : ''}"><td><b>${porHora ? f.t : et(f.t)}</b>${f === pico ? ' <span class="st-tag">pico</span>' : ''}</td><td>${num(+f.visitantes)}</td><td>${num(+f.vistas)}</td><td>${(+f.vistas / Math.max(1, +f.visitantes)).toFixed(1)}</td><td>${dur(f.segundos)}</td><td>${dur(+f.segundos / Math.max(1, +f.visitantes))}</td><td>${num(+f.clics)}</td></tr>`).join('')}
    <tr class="st-total"><td><b>Total</b></td><td><b>${num(tot.u)}</b></td><td><b>${num(tot.v)}</b></td><td>${(tot.v / Math.max(1, tot.u)).toFixed(1)}</td><td><b>${dur(tot.s)}</b></td><td>${dur(tot.s / Math.max(1, tot.u))}</td><td><b>${num(tot.c)}</b></td></tr>
  </tbody></table></div>` : '';
  return `${resumen}<div class="st-graf"><svg viewBox="0 0 ${W} ${H}" width="100%" class="g-svg" role="img" aria-label="${esc(M.t)} por ${porHora ? 'hora' : 'periodo'}">${guias}${futuro}${barras}</svg><div class="st-tip" hidden></div></div>
  <p class="sub" style="font-size:12px">Cada barra muestra <b>${M.t.toLowerCase()}</b> ${porHora ? 'en esa hora' : 'en ese periodo'}. Cambia la métrica con los botones de arriba y pasa el mouse por una barra para ver todo su detalle.</p>
  ${tabla}`;
}

// Tarjeta de detalle del gráfico (delegada: el gráfico se repinta solo)
document.addEventListener('mousemove', e => {
  const z = e.target.closest && e.target.closest('.st-graf .g-zona');
  const graf = e.target.closest && e.target.closest('.st-graf');
  if (!graf) return;
  const tip = graf.querySelector('.st-tip');
  graf.querySelectorAll('.g-zona.on').forEach(x => x !== z && x.classList.remove('on'));
  const f = z && sit.filasGraf?.[+z.dataset.i];
  if (!f) { tip.hidden = true; return; }
  z.classList.add('on');
  tip.innerHTML = `<b>${esc(f.t)}</b>
    <div><span>Páginas vistas</span><b>${num(f.vistas)}</b></div>
    <div><span>Visitas</span><b>${num(f.visitas)}</b></div>
    <div><span>Tiempo activo</span><b>${dur(f.seg)}</b></div>
    <div><span>Clics</span><b>${num(f.clics)}</b></div>
    ${f.anon ? `<small>${num(f.anon)} de las visitas son anónimas (sin cookies): cada página cuenta como una visita.</small>` : ''}`;
  tip.hidden = false;
  const r = graf.getBoundingClientRect(), zr = z.getBoundingClientRect();
  const izq = Math.min(Math.max(8, zr.left - r.left + zr.width / 2 - tip.offsetWidth / 2), r.width - tip.offsetWidth - 8);
  tip.style.left = izq + 'px'; tip.style.top = Math.max(0, e.clientY - r.top - tip.offsetHeight - 14) + 'px';
});
document.addEventListener('mouseout', e => {
  const graf = e.target.closest && e.target.closest('.st-graf');
  if (!graf || graf.contains(e.relatedTarget)) return;
  graf.querySelector('.st-tip').hidden = true;
  graf.querySelectorAll('.g-zona.on').forEach(x => x.classList.remove('on'));
  if (sit.pendiente) { sit.pendiente = false; repintarSeguro(); }
});

function listaBarras(filas, etiqueta, valor, fmt = num, color = '#4f46e5') {
  if (!filas.length) return '<p class="vacio">Sin datos aún.</p>';
  const max = Math.max(1, ...filas.map(f => +f[valor]));
  const total = filas.reduce((a, f) => a + +f[valor], 0) || 1;
  return `<div class="st-lista">${filas.map(f => `<div class="st-fila"><span class="tt" title="${esc(f[etiqueta] || '—')}">${esc(f[etiqueta] || '—')}</span>
    <span class="st-barra"><i style="width:${(+f[valor] / max * 100).toFixed(1)}%;background:${color}"></i></span><b>${fmt(+f[valor])}</b><small>${Math.round(+f[valor] / total * 100)} %</small></div>`).join('')}</div>`;
}

function vSitios() {
  const d = sit.datos;
  if (!d || sit.clave !== claveSit()) cargarSitios();
  const nombres = d?.sitios || {};
  const chips = `<div class="st-chips"><button data-st="" class="${!sit.sitio ? 'on' : ''}">Todos</button>${Object.entries(nombres).map(([k, s]) => {
    const vivo = (d?.enVivo || []).find(x => x.sitio === k);
    return `<button data-st="${k}" class="${sit.sitio === k ? 'on' : ''}">${esc(s.nombre)}${vivo ? ` <i class="st-vivo">${vivo.n}</i>` : ''}</button>`;
  }).join('')}</div>`;
  const ops = [['hoy', 'Hoy'], ['dia', 'Día'], ['7', '7 días'], ['30', '30 días'], ['90', '90 días'], ['365', 'Año'], ['calendario', 'Mes/Año']];
  const filtro = `<span class="seg seg-rango" id="st-rango">${ops.map(([k, t]) => `<button data-sr="${k}" class="${sit.rango === k ? 'on' : ''}">${t}</button>`).join('')}${sit.rango === 'dia' ? `<input type="date" id="st-dia" class="rango-dia" value="${sit.fecha || hoyLima()}" max="${hoyLima()}">` : ''}</span>`;
  const cab = `<section class="card st-filtros${sitFijo ? ' fijo' : ''}" id="st-filtros"><div class="st-filtros-fila"><span class="st-filtros-tit">Sitios de clientes</span>${chips}${filtro}${sit.rango === 'calendario' ? filtrosCalendario('st', sit, d?.anios || []) : ''}</div></section>`;
  if (!d || sit.clave !== claveSit()) return cab + '<div class="spin"></div>';
  if (d.error) return cab + `<div class="card panel"><p class="vacio">${esc(d.error)}</p></div>`;
  const t = d.total || {}, s = d.sesion || {};
  const visitas = +s.n || 0, rebote = visitas ? Math.round(+s.rebote / visitas * 100) : 0;
  const vivoTotal = (d.enVivo || []).reduce((a, x) => a + +x.n, 0);
  const sitioInfo = sit.sitio ? nombres[sit.sitio] : null;
  const porHora = sit.rango === 'hoy' || sit.rango === 'dia';
  const titSerie = porHora ? 'Conexiones por hora' : sit.rango === '365' || (sit.rango === 'calendario' && !sit.mes) ? 'Visitas por mes' : 'Visitas por día';
  const horas = Array.from({ length: 24 }, (_, h) => ({ h: String(h).padStart(2, '0') + ':00', sesiones: +((d.horas || []).find(x => +x.h === h)?.sesiones || 0) }));
  const horaPico = horas.reduce((a, x) => (x.sesiones > a.sesiones ? x : a), { sesiones: 0 });
  const sinDatos = !+t.vistas && !visitas;
  return cab + `
    ${sitioInfo ? `<p class="sub" style="margin:-6px 0 14px">🌐 <a href="${esc(sitioInfo.url)}" target="_blank" rel="noopener">${esc(sitioInfo.url.replace('https://', ''))}</a></p>` : ''}
    ${sinDatos ? `<div class="card panel" style="margin-bottom:16px"><p class="vacio">Aún no hay visitas registradas en este periodo. El contador empieza a sumar desde que cada sitio se publica con el script de QUBIRA.</p></div>` : ''}
    <section class="grid g4">
      ${kpi('Visitantes', num(+t.visitantes || 0), `<div class="delta eq">${+t.anonimas ? `${num(+t.anonimas)} visitas anónimas, sin cookies` : `${num(+s.nuevas || 0)} visitas de personas nuevas`}</div>`, 'i-users', '#4f46e5')}
      ${kpi('Visitas (sesiones)', num(visitas), `<div class="delta eq">${num(+t.vistas || 0)} páginas vistas · ${(+s.paginas_medias || 0).toFixed(1)} por visita</div>`, 'i-eye', '#0891b2')}
      ${kpi('Tiempo medio por visita', dur(s.seg_medio), `<div class="delta eq">${dur(t.segundos)} de tiempo activo en total</div>`, 'i-activity', '#059669')}
      ${kpi('Interacción', num(+t.clics || 0) + ' clics', `<div class="delta eq">rebote ${rebote} % · ${vivoTotal ? `<b style="color:var(--ok)">● ${vivoTotal} en línea ahora</b>` : 'nadie en línea'}</div>`, 'i-zap', '#db2777')}
    </section>
    <section class="card panel" style="margin-bottom:16px"><div class="sec-title">${titSerie}${porHora ? ` · ${sit.rango === 'hoy' ? 'Hoy' : esc(sit.fecha || hoyLima())}` : ''}<span class="st-act"><i></i><span id="st-act">${textoActualizado()}</span></span></div>${barrasSerie(d.serie || [], sit.rango)}</section>
    ${!sit.sitio ? `<section class="card panel" style="margin-bottom:16px"><div class="sec-title">Comparación de sitios</div>
      <div class="scroll"><table><thead><tr><th>Sitio</th><th>Visitantes</th><th>Visitas</th><th>Páginas vistas</th><th>Tiempo activo</th><th>Tiempo medio</th><th>En línea</th></tr></thead><tbody>
      ${Object.entries(nombres).map(([k, n]) => { const r = (d.porSitio || []).find(x => x.sitio === k) || {}; const v = (d.enVivo || []).find(x => x.sitio === k);
        return `<tr class="st-click" data-st="${k}"><td><b>${esc(n.nombre)}</b><br><small class="sub">${esc(n.url.replace('https://', ''))}</small></td><td><b>${num(+r.visitantes || 0)}</b></td><td>${num(+r.sesiones || 0)}</td><td>${num(+r.vistas || 0)}</td><td>${dur(r.segundos)}</td><td>${r.sesiones ? dur(+r.segundos / +r.sesiones) : '—'}</td><td>${v ? `<span class="chip ok">● ${v.n}</span>` : '—'}</td></tr>`; }).join('')}
      </tbody></table></div></section>` : ''}
    <section class="grid g2">
      <div class="card panel"><div class="sec-title">Páginas más vistas</div>
        ${(d.paginas || []).length ? `<div class="scroll"><table><thead><tr><th>Página</th><th>Vistas</th><th>Visitantes</th><th>Tiempo medio</th></tr></thead><tbody>
          ${d.paginas.map(p => `<tr><td><b>${esc(p.titulo || p.ruta)}</b><br><small class="sub">${esc(p.ruta)}</small></td><td>${num(+p.vistas)}</td><td>${num(+p.visitantes)}</td><td>${dur(+p.segundos / Math.max(1, +p.vistas))}</td></tr>`).join('')}
        </tbody></table></div>` : '<p class="vacio">Sin datos aún.</p>'}</div>
      <div class="card panel"><div class="sec-title">Qué tocan los visitantes</div>${listaBarras(d.clics || [], 'etiqueta', 'clics', num, '#db2777')}</div>
    </section>
    <section class="grid g2">
      <div class="card panel"><div class="sec-title">Horas en que más se conectan</div>${barras24(horas.map(x => x.sesiones || null), '#4f46e5', ' visitas', true)}
        <p class="sub" style="font-size:12px">${horaPico.sesiones ? `Hora pico: <b>${horaPico.h}</b> (${num(horaPico.sesiones)} visitas en el periodo).` : 'Sin datos aún.'}</p></div>
      <div class="card panel"><div class="sec-title">De dónde llegan</div>${listaBarras(d.origen || [], 'origen', 'sesiones', num, '#0891b2')}</div>
    </section>
    ${typeof seccionesSitio === 'function' ? seccionesSitio(d) : ''}
    <section class="grid g3" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px">
      <div class="card panel"><div class="sec-title">Países <small>por zona horaria</small></div>${listaBarras(d.paises || [], 'pais', 'visitantes', num, '#059669')}</div>
      <div class="card panel"><div class="sec-title">Dispositivos</div>${listaBarras(d.dispositivos || [], 'dispositivo', 'visitantes', num, '#7c3aed')}</div>
      <div class="card panel"><div class="sec-title">Navegadores</div>${listaBarras(d.navegadores || [], 'navegador', 'visitantes', num, '#d97706')}</div>
    </section>`;
}

/* Barra de sitios y periodo fija bajo la cabecera mientras se baja por la página */
let sitFijo = false;
function medirTopbar() {
  const tb = document.querySelector('.topbar');
  if (tb) document.documentElement.style.setProperty('--topbar-h', tb.offsetHeight + 'px');
}
function revisarFijo() {
  const el = document.getElementById('st-filtros'), tb = document.querySelector('.topbar');
  if (!el || !tb) return;
  const fijo = el.getBoundingClientRect().top <= tb.getBoundingClientRect().bottom + 1 && window.scrollY > 0;
  if (fijo !== sitFijo) { sitFijo = fijo; }
  el.classList.toggle('fijo', fijo);
}
window.addEventListener('scroll', revisarFijo, { passive: true });
window.addEventListener('resize', () => { medirTopbar(); revisarFijo(); });
if (window.ResizeObserver) document.addEventListener('DOMContentLoaded', () => { const tb = document.querySelector('.topbar'); if (tb) new ResizeObserver(medirTopbar).observe(tb); });
medirTopbar();

function enlazarSitios() {
  medirTopbar(); requestAnimationFrame(revisarFijo);
  // El sitio elegido queda a la vista dentro de la fila desplazable
  const on = document.querySelector('.st-filtros .st-chips button.on');
  if (on) { const fila = on.parentElement; fila.scrollLeft = Math.max(0, on.offsetLeft - fila.offsetLeft - 40); }
  document.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { sit.sitio = b.dataset.st; pintar(); });
  document.querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { sit.metrica = b.dataset.sm; repintarSeguro(); });
  document.querySelectorAll('[data-sr]').forEach(b => b.onclick = () => { sit.rango = b.dataset.sr; if (sit.rango === 'dia' && !sit.fecha) sit.fecha = new Date(Date.now() - 29 * 36e5).toISOString().slice(0, 10); pintar(); });
  const di = document.getElementById('st-dia');
  enlazarCalendarioPeriodo('st', sit, pintar, false);
  if (di) di.onchange = () => { if (di.value) { sit.fecha = di.value; di.blur(); pintar(); } };
}
