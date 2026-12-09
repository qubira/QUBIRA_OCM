/* ============================================================
   OCM — Detalle de cada tarjeta (KPI)
   Al tocar cualquier tarjeta se abre una ventana con la información
   que explica ese número: evolución día a día, videos que más aportan,
   contactos, visitas, etc. La ventana se actualiza sola mientras está
   abierta (con cada sincronización y cada 15 s).
   Usa las globales de index.html: estado, esc, num, ico, fdia,
   y de otros módulos: cli (clientes.js), sit (sitios.js).
   ============================================================ */

const kd = { abierto: null, timer: null, expandidas: new Set() };
// Títulos de TikTok: sin ** de markdown ni espacios repetidos
const kdLimpio = t => String(t || 'Video sin título').replace(/\*+/g, '').replace(/\s+/g, ' ').trim();

// ─── Datos de apoyo ─────────────────────────────────────────────────────────
const kdVideos = () => estado.datos?.videos || [];
const kdHist = () => (estado.datos?.historial || []).slice().sort((a, b) => a.fecha.localeCompare(b.fecha));
const kdInter = v => (+v.likes || 0) + (+v.comentarios || 0) + (+v.compartidos || 0);
const kdMediana = arr => { const s = arr.slice().sort((a, b) => a - b); if (!s.length) return 0; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const kdPct = (a, b) => b ? (a / b * 100) : 0;
const kdFmt = n => Number(n || 0).toLocaleString('es-PE', { maximumFractionDigits: 1 });

// Lo ganado cada día sumando todos los videos (la serie diaria guarda acumulados)
function kdGananciaDiaria(campo, dias = 30) {
  const porVideo = {};
  for (const d of estado.datos?.diario || []) (porVideo[d.video_id] ||= []).push(d);
  const tot = {};
  for (const id in porVideo) {
    const s = porVideo[id].sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (let i = 1; i < s.length; i++) tot[s[i].fecha] = (tot[s[i].fecha] || 0) + Math.max(0, (+s[i][campo] || 0) - (+s[i - 1][campo] || 0));
  }
  return Object.keys(tot).sort().slice(-dias).map(f => ({ fecha: f, v: tot[f] }));
}
// Cambio diario de un dato de la cuenta (seguidores, likes, videos)
function kdCambioCuenta(campo, dias = 30) {
  const h = kdHist(), out = [];
  for (let i = 1; i < h.length; i++) out.push({ fecha: h[i].fecha, v: (+h[i][campo] || 0) - (+h[i - 1][campo] || 0), total: +h[i][campo] || 0 });
  return out.slice(-dias);
}
// Lo ganado por cada video en los últimos N días
function kdGanadoPorVideo(campo, dias = 7) {
  const desde = new Date(Date.now() - 5 * 36e5 - dias * 864e5).toISOString().slice(0, 10);
  const porVideo = {};
  for (const d of estado.datos?.diario || []) (porVideo[d.video_id] ||= []).push(d);
  return kdVideos().map(v => {
    const s = (porVideo[v.video_id] || []).sort((a, b) => a.fecha.localeCompare(b.fecha));
    const previo = s.filter(x => x.fecha <= desde).at(-1);
    const nuevo = v.publicado_en && new Date(v.publicado_en) > new Date(desde);
    const base = previo ? +previo[campo] || 0 : nuevo ? 0 : (s[0] ? +s[0][campo] || 0 : +v[campo] || 0);
    return { v, g: Math.max(0, (+v[campo] || 0) - base) };
  }).filter(x => x.g > 0).sort((a, b) => b.g - a.g);
}

// ─── Piezas visuales ────────────────────────────────────────────────────────
function kdBarras(serie, { fmt = kdFmt, color = 'var(--primary)', titulo = '', unidad = 'día', sinTotal = false } = {}) {
  if (!serie.length) return `<p class="vacio">Aún no hay suficiente histórico para este gráfico.</p>`;
  const max = Math.max(1, ...serie.map(x => Math.abs(x.v)));
  const total = serie.reduce((a, x) => a + x.v, 0);
  const mejor = serie.reduce((a, x) => x.v > a.v ? x : a, serie[0]);
  return `<div class="kd-graf-cab"><b>${titulo}</b><small>${sinTotal ? '' : `Total ${fmt(total)} · `}mejor ${unidad} ${fdia(mejor.fecha)} (${fmt(mejor.v)})</small></div>
    <div class="kd-barras${serie.length > 16 ? ' densa' : ''}">${serie.map(x => `<div class="kd-b" title="${esc(fdia(x.fecha))}: ${esc(fmt(x.v))}"><i style="height:${Math.max(2, Math.abs(x.v) / max * 100)}%;background:${x.v < 0 ? 'var(--err)' : color}"></i><span>${x.v ? fmt(x.v) : ''}</span></div>`).join('')}</div>
    <div class="kd-ejes"><span>${fdia(serie[0].fecha)}</span><span>${fdia(serie.at(-1).fecha)}</span></div>`;
}
function kdTablaVideos(filas, cols, { titulo = '', vacio = 'Sin videos con datos.', limite = 5 } = {}) {
  const abierta = kd.expandidas.has(titulo), visibles = abierta ? filas.length : limite;
  if (!filas.length) return `<div class="kd-sec"><h4>${titulo}</h4><p class="vacio">${vacio}</p></div>`;
  return `<div class="kd-sec"><h4>${titulo}</h4><div class="kd-tabla-scroll" tabindex="0" role="region" aria-label="${esc(titulo)}"><table class="kd-tabla kd-c${cols.length}"><thead><tr><th class="pos">#</th><th>Video</th>${cols.map(c => `<th class="n">${c[0]}</th>`).join('')}</tr></thead><tbody>
    ${filas.slice(0, visibles).map((f, i) => { const v = f.v || f, tt = esc(kdLimpio(v.titulo)); return `<tr>
      <td class="pos">${i + 1}</td>
      <td><div class="kd-vid">${v.portada ? `<img src="${esc(v.portada)}" alt="" loading="lazy">` : ''}<div>${v.enlace ? `<a href="${esc(v.enlace)}" target="_blank" rel="noopener" title="${tt}">${tt}</a>` : `<b title="${tt}">${tt}</b>`}<small>${v.publicado_en ? 'Publicado ' + fdia(v.publicado_en) : ''}</small></div></div></td>
      ${cols.map(c => `<td class="n">${c[1](f)}</td>`).join('')}</tr>`; }).join('')}
  </tbody></table></div>${filas.length > limite ? `<button class="kd-mas" data-kd-mas="${esc(titulo)}">${abierta ? 'Ver menos ▲' : `Ver ${filas.length - limite} más ▼`}</button>` : ''}</div>`;
}
const kdNota = t => `<div class="kd-nota">💡 ${t}</div>`;
const kdLista = (titulo, filas, vacio = 'Sin datos en este periodo.') => `<div class="kd-sec"><h4>${titulo}</h4>${filas.length ? `<div class="kd-lista">${filas.slice(0, 8).map(([a, b, pct]) => `<div class="kd-li"><span>${a}</span>${pct != null ? `<i><em style="width:${Math.max(2, pct)}%"></em></i>` : ''}<b>${b}</b></div>`).join('')}</div>` : `<p class="vacio">${vacio}</p>`}</div>`;
const kdIr = (vista, texto) => `<button class="btn btn-sec kd-ir" data-kd-ir="${vista}">${texto} →</button>`;

// ─── Contenido según la tarjeta ─────────────────────────────────────────────
function kdContenido(titulo) {
  const t = titulo.toLowerCase(), vista = estado.vista;
  if (vista === 'clientes') return kdClientes(t);
  if (vista === 'sitios') return kdSitios(t);
  const V = kdVideos();
  if (!estado.datos?.cuenta) return '<p class="vacio">Conecta la cuenta de TikTok para ver el detalle.</p>';
  const porVistas = V.slice().sort((a, b) => (+b.vistas || 0) - (+a.vistas || 0));
  const colVistas = ['Vistas', f => num(f.vistas ?? f.v?.vistas)];

  if (t.includes('seguidor') || t.includes('proyección') || t.includes('media diaria')) {
    const s = kdCambioCuenta('seguidores'), h = kdHist(), ult = h.at(-1);
    const prom = s.length ? s.reduce((a, x) => a + x.v, 0) / s.length : 0;
    const extra = t.includes('ratio') ? kdBarras(h.slice(-30).map(x => ({ fecha: x.fecha, v: x.seguidores ? +(x.likes / x.seguidores).toFixed(2) : 0 })), { titulo: 'Likes por seguidor, día a día', color: 'var(--violet)', sinTotal: true }) : '';
    return `${extra || kdBarras(s, { titulo: 'Seguidores ganados por día (últimos 30 días)', color: '#db2777', fmt: n => (n > 0 ? '+' : '') + kdFmt(n) })}
      <div class="kd-resumen"><div><small>Seguidores hoy</small><b>${num(ult?.seguidores)}</b></div><div><small>Promedio diario</small><b>${prom >= 0 ? '+' : ''}${kdFmt(prom)}</b></div><div><small>En 30 días al ritmo actual</small><b>${num(Math.round((+ult?.seguidores || 0) + prom * 30))}</b></div></div>
      ${kdLista('Últimos días', s.slice(-7).reverse().map(x => [fdia(x.fecha), `${x.v > 0 ? '+' : ''}${num(x.v)} <small class="sub">(${num(x.total)})</small>`]))}
      ${kdTablaVideos(kdGanadoPorVideo('vistas', 7), [['Vistas en 7 días', f => '+' + num(f.g)]], { titulo: 'Videos que más empujaron esta semana', limite: 5 })}
      ${kdNota('TikTok no dice qué video trajo cada seguidor; los días con más seguidores suelen coincidir con los videos que más vistas ganaron.')}`;
  }
  if (t.includes('videos publicados')) {
    const ord = V.slice().sort((a, b) => new Date(b.publicado_en || 0) - new Date(a.publicado_en || 0));
    const semanas = {};
    for (const v of V) if (v.publicado_en) { const d = new Date(v.publicado_en); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); const k = d.toISOString().slice(0, 10); semanas[k] = (semanas[k] || 0) + 1; }
    const serie = Object.keys(semanas).sort().slice(-12).map(f => ({ fecha: f, v: semanas[f] }));
    return `${kdBarras(serie, { titulo: 'Videos publicados por semana', color: '#4f46e5', unidad: 'semana' })}
      ${kdTablaVideos(ord, [colVistas, ['Likes', f => num(f.likes)], ['Coment.', f => num(f.comentarios)]], { titulo: 'Publicaciones más recientes', limite: 5 })}`;
  }
  if (t.includes('coment')) {
    const g = kdGanadoPorVideo('comentarios', 7);
    return `${kdBarras(kdGananciaDiaria('comentarios'), { titulo: 'Comentarios nuevos por día (últimos 30 días)', color: '#059669' })}
      ${kdTablaVideos(g, [['Nuevos en 7 días', f => '+' + num(f.g)], ['Total', f => num(f.v.comentarios)]], { titulo: 'Videos con comentarios nuevos (7 días)', vacio: 'Ningún video recibió comentarios en los últimos 7 días.' })}
      ${kdTablaVideos(V.slice().sort((a, b) => (+b.comentarios || 0) - (+a.comentarios || 0)).filter(v => +v.comentarios), [['Comentarios', f => num(f.comentarios)], ['Por cada 1 000 vistas', f => kdFmt(kdPct(+f.comentarios, +f.vistas) * 10)]], { titulo: 'Videos con más comentarios', limite: 5 })}
      ${kdNota('Este número lo da TikTok e incluye las respuestas de la propia cuenta. Para ver quién comentó y darle seguimiento usa Clientes TikTok.')}
      ${kdIr('clientes', 'Ir a Clientes TikTok')}`;
  }
  if (t.includes('compart')) {
    return `${kdBarras(kdGananciaDiaria('compartidos'), { titulo: 'Veces compartido por día (últimos 30 días)', color: '#d97706' })}
      ${kdTablaVideos(V.slice().sort((a, b) => (+b.compartidos || 0) - (+a.compartidos || 0)).filter(v => +v.compartidos), [['Compartidos', f => num(f.compartidos)], ['Por cada 1 000 vistas', f => kdFmt(kdPct(+f.compartidos, +f.vistas) * 10)]], { titulo: 'Videos más compartidos', vacio: 'Aún nadie compartió los videos.' })}
      ${kdNota('Compartir es la señal de viralidad más fuerte: el video llega a gente que no te sigue.')}`;
  }
  if (t.includes('like')) {
    const porRatio = t.includes('100 vistas');
    const ord = V.slice().sort((a, b) => porRatio ? kdPct(+b.likes, +b.vistas) - kdPct(+a.likes, +a.vistas) : (+b.likes || 0) - (+a.likes || 0)).filter(v => +v.likes);
    return `${kdBarras(kdGananciaDiaria('likes'), { titulo: 'Likes ganados por día (últimos 30 días)', color: '#e11d48' })}
      ${kdTablaVideos(kdGanadoPorVideo('likes', 7), [['Likes en 7 días', f => '+' + num(f.g)]], { titulo: 'Videos que más likes ganaron esta semana', limite: 5, vacio: 'Sin likes nuevos en los últimos 7 días.' })}
      ${kdTablaVideos(ord, [['Likes', f => num(f.likes)], ['Por cada 100 vistas', f => kdFmt(kdPct(+f.likes, +f.vistas))]], { titulo: porRatio ? 'Videos con mejor aprobación' : 'Videos con más likes', limite: 5 })}`;
  }
  if (t.includes('interacci')) {
    const ord = V.filter(v => +v.vistas).sort((a, b) => kdPct(kdInter(b), +b.vistas) - kdPct(kdInter(a), +a.vistas));
    const tot = V.reduce((a, v) => a + kdInter(v), 0), vis = V.reduce((a, v) => a + (+v.vistas || 0), 0);
    return `<div class="kd-resumen"><div><small>Likes</small><b>${num(V.reduce((a, v) => a + (+v.likes || 0), 0))}</b></div><div><small>Comentarios</small><b>${num(V.reduce((a, v) => a + (+v.comentarios || 0), 0))}</b></div><div><small>Compartidos</small><b>${num(V.reduce((a, v) => a + (+v.compartidos || 0), 0))}</b></div><div><small>Tasa total</small><b>${kdFmt(kdPct(tot, vis))} %</b></div></div>
      ${kdTablaVideos(ord, [['Interacciones', f => num(kdInter(f))], colVistas, ['Tasa', f => kdFmt(kdPct(kdInter(f), +f.vistas)) + ' %']], { titulo: 'Videos que más hacen reaccionar (por tasa)', limite: 5 })}
      ${kdNota('Tasa de interacción = (likes + comentarios + compartidos) ÷ vistas. En TikTok, de 3 % a 6 % se considera bueno.')}`;
  }
  // Vistas, alcance, mediana, concentración, estrellas
  const vistas = V.map(v => +v.vistas || 0), med = kdMediana(vistas), total = vistas.reduce((a, b) => a + b, 0);
  const seg = +kdHist().at(-1)?.seguidores || 0;
  const cols = [colVistas, ['vs. mediana', f => { const x = +f.vistas || 0; return `<span style="color:${x >= med ? 'var(--ok)' : 'var(--muted)'}">${med ? (x / med).toFixed(1) + '×' : '—'}</span>`; }], ['% del total', f => kdFmt(kdPct(+f.vistas, total)) + ' %']];
  return `${kdBarras(kdGananciaDiaria('vistas'), { titulo: 'Vistas ganadas por día (últimos 30 días)', color: '#0891b2' })}
    <div class="kd-resumen"><div><small>Vistas totales</small><b>${num(total)}</b></div><div><small>Mediana por video</small><b>${num(Math.round(med))}</b></div><div><small>Media por video</small><b>${num(Math.round(total / (V.length || 1)))}</b></div><div><small>Sobre la mediana</small><b>${V.filter(v => +v.vistas > med).length} de ${V.length}</b></div>${seg ? `<div><small>Alcance medio / seguidores</small><b>${kdFmt(kdPct(total / (V.length || 1), seg))} %</b></div>` : ''}</div>
    ${kdTablaVideos(kdGanadoPorVideo('vistas', 7), [['Vistas en 7 días', f => '+' + num(f.g)]], { titulo: 'Videos que más vistas ganaron esta semana', limite: 5 })}
    ${kdTablaVideos(porVistas, cols, { titulo: 'Ranking de videos por vistas', limite: 5 })}
    ${kdNota('La mediana es el video «típico»: la mitad de los videos está por encima y la otra mitad por debajo. Sirve más que la media cuando un video se dispara.')}`;
}

function kdClientes(t) {
  const d = typeof cli !== 'undefined' ? cli.datos : null;
  if (!d) return '<div class="spin"></div>';
  const C = d.contactos || [];
  const fila = c => `<button class="kd-contacto" data-kd-cli="${c.id}"><b>@${esc(c.usuario)}</b>${c.nombre ? ` <small>${esc(c.nombre)}</small>` : ''}<span>${esc(c.ultima?.texto || '')}</span>
    <em>${c.sin_responder ? `<i class="pend">${num(c.sin_responder)} sin responder · ${esc(cliHace(c.pendiente_desde))}</i>` : '<i class="ok">✓ al día</i>'}</em></button>`;
  let lista = C, tit = 'Todos los contactos';
  if (t.includes('sin responder')) { lista = C.filter(c => c.sin_responder).sort((a, b) => new Date(a.pendiente_desde) - new Date(b.pendiente_desde)); tit = 'Esperan respuesta (el más antiguo primero)'; }
  if (t.includes('contactos')) lista = C.slice().sort((a, b) => new Date(b.creado_en) - new Date(a.creado_en));
  const r = d.resumen || {};
  const nuevos = typeof cliComentNuevos === 'function' ? cliComentNuevos() : [];
  return `<div class="kd-resumen"><div><small>Contactos</small><b>${num(r.contactos || 0)}</b></div><div><small>Sin responder</small><b style="color:${r.sin_responder ? 'var(--err)' : 'inherit'}">${num(r.sin_responder || 0)}</b></div><div><small>Más de 24 h</small><b>${num(r.atrasados || 0)}</b></div><div><small>Tiempo de respuesta</small><b>${cliMin(r.minutos_respuesta)}</b></div></div>
    ${kdLista('Por estado', Object.entries(CLI_ESTADOS).map(([k, [n]]) => [n, num((r.por_estado || {})[k] || 0), kdPct((r.por_estado || {})[k] || 0, r.contactos || 1)]))}
    ${nuevos.length ? kdLista('Comentarios nuevos sin registrar (según TikTok)', nuevos.map(x => [esc(x.titulo), '+' + num(x.nuevos)])) : ''}
    <div class="kd-sec"><h4>${tit}</h4>${lista.length ? `<div class="kd-contactos">${lista.slice(0, 8).map(fila).join('')}</div>` : '<p class="vacio">Nadie en esta lista.</p>'}</div>
    ${kdNota('Toca un contacto para abrir su ficha.')}`;
}

function kdSitios(t) {
  const d = typeof sit !== 'undefined' ? sit.datos : null;
  if (!d || d.error) return `<p class="vacio">${esc(d?.error || 'Cargando…')}</p>`;
  const dur = s => { s = Math.round(+s || 0); return s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${s % 60} s`; };
  const tot = arr => arr.reduce((a, x) => a + x, 0) || 1;
  const listaDe = (arr, et, val, f = num) => { const T = tot(arr.map(x => +x[val] || 0)); return arr.map(x => [esc(x[et] || '—'), f(+x[val] || 0), kdPct(+x[val] || 0, T)]); };
  const serie = (d.serie || []).map(x => ({ fecha: x.t, v: +x.visitantes || +x.vistas || 0 }));
  const graf = serie.length > 1 ? `<div class="kd-graf-cab"><b>Evolución en el periodo</b></div><div class="kd-barras">${serie.map(x => `<div class="kd-b" title="${esc(x.fecha)}: ${num(x.v)}"><i style="height:${Math.max(2, x.v / Math.max(1, ...serie.map(y => y.v)) * 100)}%;background:#4f46e5"></i></div>`).join('')}</div>` : '';
  const recientes = (d.recientes || []).slice(0, 12).map(r => [`${esc(r.hora)} · ${esc(r.pais || '—')} · ${esc(r.dispositivo || '')}${r.en_linea ? ' <b style="color:var(--ok)">● en línea</b>' : ''}`, `${num(r.paginas)} pág. · ${dur(r.seg)}`]);
  if (t.includes('visitantes')) return `${graf}${kdLista('De dónde son (país)', listaDe(d.paises || [], 'pais', 'visitantes'))}${kdLista('Cómo llegaron', listaDe(d.origen || [], 'origen', 'sesiones'))}${kdLista('Dispositivo', listaDe(d.dispositivos || [], 'dispositivo', 'visitantes'))}${kdLista('Idioma', listaDe(d.idiomas || [], 'idioma', 'visitantes'))}
    ${kdNota('Las visitas son anónimas y sin cookies: no guardamos IP ni identificamos a las personas. Las visitas del equipo de QUBIRA no se cuentan.')}`;
  if (t.includes('visitas')) return `${graf}${kdLista('Últimas visitas', recientes)}${kdLista('Páginas más vistas', listaDe(d.paginas || [], 'titulo', 'vistas'))}${kdLista('Por sitio', listaDe(d.porSitio || [], 'sitio', 'sesiones'))}`;
  if (t.includes('tiempo')) return `${kdLista('Páginas donde más tiempo pasan', (d.paginas || []).slice().sort((a, b) => b.segundos - a.segundos).map(p => [esc(p.titulo || p.ruta), dur(p.segundos / Math.max(1, +p.visitantes || 1)) + ' por persona']))}${kdLista('Duración de las visitas', listaDe(d.duraciones || [], 'rango', 'visitas'))}${kdLista('Últimas visitas', recientes)}`;
  return `${kdLista('Qué botones y enlaces tocan', listaDe(d.clics || [], 'etiqueta', 'clics'))}${kdLista('Por dónde entran', listaDe(d.entradas || [], 'ruta', 'visitas'))}${kdLista('Por dónde se van', listaDe(d.salidas || [], 'ruta', 'salidas'))}
    ${kdNota('Rebote = visitas de una sola página y menos de 10 segundos.')}`;
}

// ─── Ventana ────────────────────────────────────────────────────────────────
function kdTarjetas() { return [...document.querySelectorAll('#app .kpi')]; }
function kdTitulo(card) { return card.querySelector('small')?.textContent.trim() || ''; }

function kdAbrir(card) {
  const tarjetas = kdTarjetas(), titulo = kdTitulo(card);
  const indice = tarjetas.filter(c => kdTitulo(c) === titulo).indexOf(card);
  kd.abierto = { titulo, indice, vista: estado.vista };
  let m = document.getElementById('kd-modal');
  if (!m) {
    m = document.createElement('dialog');
    m.id = 'kd-modal';
    m.className = 'kd-ventana';
    m.setAttribute('aria-labelledby', 'kd-tit');
    m.innerHTML = `<header class="kd-encabezado"><div id="kd-cab"></div><button type="button" class="kd-cerrar" data-kd-cerrar aria-label="Cerrar detalle" autofocus>×</button></header><div id="kd-cuerpo"></div>`;
    document.body.appendChild(m);
    m.addEventListener('cancel', e => { e.preventDefault(); kdCerrar(); });
    let enFondo = false;
    m.addEventListener('pointerdown', e => { enFondo = e.target === m; });
    m.addEventListener('click', e => {
      const mas = e.target.closest('[data-kd-mas]');
      if (mas) { const k = mas.dataset.kdMas; kd.expandidas.has(k) ? kd.expandidas.delete(k) : kd.expandidas.add(k); return kdRefrescar(); }
      if ((enFondo && e.target === m) || e.target.closest('[data-kd-cerrar]')) return kdCerrar();
      const ir = e.target.closest('[data-kd-ir]');
      if (ir) { kdCerrar(); location.hash = ir.dataset.kdIr; document.querySelector(`.nav-item[data-view="${ir.dataset.kdIr}"]`)?.click(); }
      const c = e.target.closest('[data-kd-cli]');
      if (c && typeof cli !== 'undefined') { kdCerrar(); cli.sel = +c.dataset.kdCli; cli.ficha = null; repintarSeguro(); cargarFicha(cli.sel); }
    });
  }
  document.body.classList.add('kd-sin-scroll');
  kdRefrescar(card);
  if (!m.open) m.showModal();
  clearInterval(kd.timer);
  kd.timer = setInterval(() => kdRefrescar(), 15000); // respaldo por si no hubo repintado
}
function kdCerrar() {
  const abierto = kd.abierto;
  const modal = document.getElementById('kd-modal');
  document.body.classList.remove('kd-sin-scroll');
  clearInterval(kd.timer); kd.abierto = null;
  modal?.close();
  modal?.remove();
  if (abierto?.vista === estado.vista) {
    kdTarjetas().filter(c => kdTitulo(c) === abierto.titulo)[abierto.indice]?.focus({ preventScroll: true });
  }
}
function kdRefrescar(card) {
  const a = kd.abierto, m = document.getElementById('kd-modal');
  if (!a || !m) return;
  if (estado.vista !== a.vista) return kdCerrar();
  card ||= kdTarjetas().filter(c => kdTitulo(c) === a.titulo)[a.indice] || kdTarjetas().find(c => kdTitulo(c) === a.titulo);
  const cuerpo = m.querySelector('#kd-cuerpo');
  if (card) {
    const col = card.style.getPropertyValue('--c');
    m.style.setProperty('--c', col);
    const valor = card.querySelector('strong')?.innerHTML || '', sub = card.querySelector('.delta, small + strong + *')?.innerHTML || '';
    m.querySelector('#kd-cab').innerHTML = `<div class="kd-cab"><div class="ico">${card.querySelector('.ico')?.innerHTML || ''}</div><div><small id="kd-tit">${esc(a.titulo)}</small><strong>${valor}</strong><div class="kd-sub">${sub}</div></div>
      <span class="kd-vivo"><i></i>Actualizado a las ${new Date().toLocaleTimeString('es-PE', { timeZone: 'America/Lima', hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span></div>`;
  }
  try {
    const contenido = kdContenido(a.titulo);
    if (a.contenido === contenido || cuerpo.contains(document.activeElement)) return;
    const scroll = cuerpo.scrollTop;
    const posiciones = [...cuerpo.querySelectorAll('.kd-tabla-scroll')].map(tabla => tabla.scrollLeft);
    cuerpo.innerHTML = contenido;
    cuerpo.scrollTop = scroll;
    cuerpo.querySelectorAll('.kd-tabla-scroll').forEach((tabla, i) => { tabla.scrollLeft = posiciones[i] || 0; });
    a.contenido = contenido;
  } catch (e) {
    a.contenido = null;
    cuerpo.innerHTML = `<p class="vacio">No se pudo armar el detalle: ${esc(e.message)}</p>`;
  }
}

// Abrir con clic o con Enter/Espacio; Esc cierra
document.addEventListener('click', e => {
  const card = e.target.closest('#app .kpi');
  if (card && !e.target.closest('a,button,input,select')) kdAbrir(card);
});
document.addEventListener('keydown', e => {
  const card = e.target.closest?.('#app .kpi');
  if (card && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); kdAbrir(card); }
});
// Cada vez que OCM repinta (sincronización, refresco de sitios o clientes) se actualiza la ventana
(function kdEngancharPintar() {
  const original = window.pintar;
  if (typeof original !== 'function') return;
  window.pintar = function () {
    const r = original.apply(this, arguments);
    kdTarjetas().forEach(c => { c.tabIndex = 0; c.setAttribute('role', 'button'); c.setAttribute('aria-haspopup', 'dialog'); c.title = 'Ver detalle'; });
    if (kd.abierto) kdRefrescar();
    return r;
  };
  pintar = window.pintar;
})();

// ─── Estilos ────────────────────────────────────────────────────────────────
(function kdEstilos() {
  const st = document.createElement('style');
  st.textContent = `
  #app .kpi { cursor: pointer; transition: transform .15s ease, box-shadow .15s ease; position: relative; }
  #app .kpi:hover { transform: translateY(-2px); box-shadow: 0 10px 24px -12px rgba(0,0,0,.25); }
  #app .kpi:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  #app .kpi::after { content: '⤢'; position: absolute; top: 8px; right: 10px; font-size: 13px; color: #cbd5e1; opacity: 0; transition: opacity .15s; }
  #app .kpi:hover::after { opacity: 1; }
  body.kd-sin-scroll { overflow: hidden; }
  .kd-ventana {
    --kd-acento: var(--c, #db2777);
    --kd-linea: #e2e8f0;
    width: min(880px, calc(100% - 48px));
    max-width: none;
    max-height: calc(100% - 48px);
    max-height: calc(100dvh - 48px);
    margin: auto;
    padding: 0;
    overflow: hidden;
    border: 1px solid var(--kd-linea);
    border-radius: 22px;
    color: var(--text);
    background: #f5f7fb;
    box-shadow: 0 24px 80px #0f172a4d;
  }
  .kd-ventana[open] { display: flex; flex-direction: column; animation: kdEntra .2s ease-out; }
  .kd-ventana::backdrop { background: #0f172a99; backdrop-filter: blur(4px); }
  @keyframes kdEntra { from { opacity: 0; transform: translateY(10px); } }
  .kd-encabezado {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 12px;
    flex: none;
    padding: 22px 24px;
    border-bottom: 1px solid var(--kd-linea);
    background: linear-gradient(115deg, color-mix(in srgb, var(--kd-acento) 9%, white), white 62%);
  }
  .kd-cab { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 6px 14px; align-items: center; }
  .kd-cab .ico { width: 52px; height: 52px; border-radius: 15px; display: grid; place-items: center; background: color-mix(in srgb, var(--kd-acento) 14%, white); color: var(--kd-acento); }
  .kd-cab small { color: #475569; font-weight: 650; font-size: 13px; }
  .kd-cab strong { display: block; font-size: clamp(24px, 4vw, 36px); line-height: 1.1; margin: 3px 0; overflow-wrap: anywhere; }
  .kd-sub { font-size: 12px; color: #475569; overflow-wrap: anywhere; }
  .kd-vivo { justify-self: start; font-size: 11px; color: #047857; font-weight: 650; display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border-radius: 20px; background: #ecfdf5; }
  .kd-vivo i { width: 6px; height: 6px; flex: none; border-radius: 50%; background: #059669; }
  .kd-cerrar { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; border: 1px solid var(--kd-linea); border-radius: 12px; background: white; color: #334155; font-size: 25px; line-height: 1; }
  .kd-cerrar:hover { background: #f1f5f9; color: #0f172a; }
  .kd-ventana :focus-visible { outline: 2px solid var(--kd-acento); outline-offset: 2px; }
  #kd-cuerpo { min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 20px 24px 24px; }
  #kd-cuerpo > :first-child { margin-top: 0; }
  #kd-cuerpo > :last-child { margin-bottom: 0; }
  @media (prefers-reduced-motion: reduce) { .kd-ventana[open] { animation: none; } #app .kpi { transition: none; } }
  .kd-graf-cab { display: flex; justify-content: space-between; gap: 10px; flex-wrap: wrap; font-size: 13px; margin-bottom: 0; padding: 14px 14px 8px; border: 1px solid var(--kd-linea); border-bottom: 0; border-radius: 14px 14px 0 0; background: white; } .kd-graf-cab small { color: var(--muted); }
  .kd-barras { display: flex; align-items: flex-end; gap: 3px; height: 130px; padding: 12px 14px 4px; border: 1px solid var(--kd-linea); border-top: 0; background: white; }
  .kd-barras:not(:has(+ .kd-ejes)) { border-radius: 0 0 14px 14px; }
  .kd-b { flex: 1; height: 100%; display: flex; flex-direction: column-reverse; align-items: center; min-width: 0; position: relative; padding-top: 16px; }
  .kd-b i { width: 100%; border-radius: 4px 4px 0 0; min-height: 2px; opacity: .85; } .kd-b:hover i { opacity: 1; }
  .kd-b span { font-size: 9.5px; color: var(--muted); white-space: nowrap; margin-bottom: 2px; overflow: hidden; max-width: 100%; }
  .kd-barras.densa .kd-b span { display: none; }
  @media (max-width: 640px) { .kd-b span { display: none; } }
  .kd-ejes { display: flex; justify-content: space-between; font-size: 11px; color: var(--muted); padding: 6px 14px 10px; margin: 0 0 16px; background: white; border: 1px solid var(--kd-linea); border-top: 0; border-radius: 0 0 14px 14px; }
  .kd-resumen { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr)); gap: 10px; margin: 6px 0 16px; }
  .kd-resumen div { background: white; border: 1px solid var(--kd-linea); border-radius: 12px; padding: 12px; overflow-wrap: anywhere; } .kd-resumen small { color: var(--muted); font-size: 11.5px; font-weight: 600; } .kd-resumen b { display: block; font-size: 18px; }
  .kd-sec { margin: 14px 0; padding: 14px; border: 1px solid var(--kd-linea); border-radius: 14px; background: white; }
  .kd-sec h4 { font-size: 14px; margin: 0 0 10px; }
  .kd-tabla-scroll { overflow: auto; border: 1px solid var(--kd-linea); border-radius: 10px; }
  .kd-tabla tbody tr:nth-child(even) { background: #f8fafc; }
  .kd-tabla thead { background: #f1f5f9; }
  .kd-tabla td:last-child, .kd-tabla th:last-child { padding-right: 12px; }
  .kd-tabla { width: 100%; border-collapse: collapse; font-size: 12.5px; } .kd-tabla th { text-align: left; color: var(--muted); font-weight: 600; font-size: 11.5px; padding: 6px 8px; border-bottom: 1px solid var(--border); }
  .kd-tabla td { padding: 7px 8px; border-bottom: 1px solid #f3f4f6; vertical-align: middle; } .kd-tabla .n { text-align: right; white-space: nowrap; } .kd-tabla .pos { color: var(--muted); width: 24px; }
  .kd-vid { display: flex; gap: 10px; align-items: center; min-width: 0; } .kd-vid img { width: 32px; height: 44px; object-fit: cover; border-radius: 6px; flex: none; }
  .kd-vid div { min-width: 0; display: flex; flex-direction: column; } .kd-vid a, .kd-vid b { color: var(--text); font-weight: 600; overflow: hidden; text-overflow: ellipsis; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; } .kd-vid small { color: var(--muted); font-size: 11px; }
  .kd-tabla { table-layout: fixed; }
  .kd-tabla .pos { width: 30px; } .kd-tabla th.n { width: 96px; white-space: normal; line-height: 1.2; }
  .kd-tabla.kd-c3 th.n { width: 86px; }
  .kd-tabla td { overflow: hidden; }
  .kd-vid a, .kd-vid b { overflow-wrap: anywhere; font-size: 12.5px; line-height: 1.3; }
  .kd-tabla-scroll { overflow-x: hidden; }
  .kd-mas { display: block; margin: 8px auto 0; font-size: 12px; font-weight: 600; color: var(--primary); background: none; border: 1px solid #fbcfe8; border-radius: 99px; padding: 5px 14px; }
  .kd-mas:hover { background: #fdf2f8; }
  .kd-tabla .kd-vid > div { align-items: flex-start; text-align: left; }
  .kd-tabla .kd-vid a, .kd-tabla .kd-vid b { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  @media (max-width: 640px) { .kd-tabla th.n { width: 74px; } .kd-vid img { width: 26px; height: 36px; } }
  @media (max-width: 480px) { .kd-tabla th:nth-child(n+5), .kd-tabla td:nth-child(n+5) { display: none; } .kd-vid img { display: none; } }
  .kd-lista { display: flex; flex-direction: column; gap: 6px; }
  .kd-li { display: grid; grid-template-columns: minmax(0, 1.3fr) 1fr auto; gap: 10px; align-items: center; font-size: 12.5px; } .kd-li > span, .kd-li > b { overflow-wrap: anywhere; }
  .kd-li:not(:has(i)) { grid-template-columns: minmax(0, 1fr) minmax(0, auto); }
  .kd-li i { height: 8px; background: #f3f4f6; border-radius: 99px; overflow: hidden; } .kd-li i em { display: block; height: 100%; background: var(--c, var(--primary)); border-radius: 99px; }
  .kd-nota { font-size: 12.5px; color: #374151; background: color-mix(in srgb, var(--kd-acento) 6%, white); border-inline-start: 3px solid var(--kd-acento); border-radius: 10px; padding: 12px; margin-top: 14px; line-height: 1.45; }
  .kd-ir { margin-top: 12px; }
  .kd-contactos { display: flex; flex-direction: column; gap: 6px; }
  .kd-contacto { text-align: left; border: 1px solid var(--border); border-radius: 10px; padding: 9px 12px; display: grid; grid-template-columns: auto 1fr; gap: 2px 8px; font-size: 13px; background: #fff; }
  .kd-contacto:hover { background: #fdf2f8; border-color: #fbcfe8; } .kd-contacto small { color: var(--muted); }
  .kd-contacto span { grid-column: 1 / -1; color: #374151; font-size: 12.5px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kd-contacto em { grid-column: 1 / -1; font-style: normal; font-size: 11.5px; } .kd-contacto .pend { color: var(--err); font-style: normal; font-weight: 700; } .kd-contacto .ok { color: var(--ok); font-style: normal; font-weight: 600; }
  @media (max-width: 640px) {
    .kd-ventana {
      position: fixed;
      inset: auto 0 0;
      width: 100%;
      max-height: 94vh;
      max-height: 94dvh;
      border-radius: 20px 20px 0 0;
    }
    .kd-encabezado { padding: 14px 14px 12px; gap: 8px; }
    .kd-cab { grid-template-columns: auto minmax(0, 1fr); gap: 8px 10px; }
    .kd-cab .ico { width: 42px; height: 42px; border-radius: 12px; }
    .kd-vivo { grid-column: 2; }
    #kd-cuerpo { padding: 12px 12px calc(16px + env(safe-area-inset-bottom)); }
    .kd-resumen { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .kd-sec { padding: 10px; }
    .kd-barras { height: 108px; gap: 2px; }
    .kd-li:has(i) { grid-template-columns: minmax(0, 1fr) minmax(0, auto); gap: 4px 8px; }
    .kd-li i { grid-column: 1 / -1; grid-row: 2; }
  }
  `;
  document.head.appendChild(st);
})();
