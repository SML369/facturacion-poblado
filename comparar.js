// Pestaña Comparar: una relacion de la clinica frente a los pacientes digitados en su periodo.
// Depende de pacientes.js (RELACIONES, PACIENTES, cruzarRelaciones, editarPaciente, ligarRelacionAFactura...)
// y de app.js (FACTURAS, cop). Se carga despues de pacientes.js y antes de app.js.

let COMPARAR_REL = '';      // id de la relacion elegida ('' = la mas reciente)
let COMPARAR_FILTRO = '';   // '' = todas | 'coincide' | 'falta' | 'sobra'

const COMPARAR_ESTADOS = {
  coincide: { icono: '✓', texto: 'Coincide' },
  falta: { icono: '✗', texto: 'Falta en la relación' },
  sobra: { icono: '+', texto: 'De más en la relación' },
};

function relacionesParaComparar() {
  return [...RELACIONES.values()]
    .map(rel => ({ rel, ...periodoRelacion(rel) }))
    .filter(x => x.desde)
    .sort((a, b) => b.hasta.localeCompare(a.hasta));
}

function relacionElegida() {
  const rels = relacionesParaComparar();
  return rels.find(x => x.rel.id === COMPARAR_REL) || rels[0] || null;
}

// Una fila por atencion de la relacion (coincide / sobra) y una por cada paciente digitado
// en el periodo que no cruzo con esta relacion (falta; `otra` = relacion donde si quedo).
function filasComparativo(elegida) {
  const { asignados, atenciones } = cruzarRelaciones();
  const pacientePorAtencion = new Map();
  for (const [pid, atencion] of asignados) pacientePorAtencion.set(atencion, PACIENTES.get(pid));

  const filas = [];
  for (const atencion of atenciones) {
    if (atencion.factura !== elegida.rel.id) continue;
    const paciente = pacientePorAtencion.get(atencion) || null;
    filas.push({ estado: paciente ? 'coincide' : 'sobra', paciente, atencion });
  }
  for (const paciente of PACIENTES.values()) {
    if (!(paciente.fecha >= elegida.desde && paciente.fecha <= elegida.hasta)) continue;
    const atencion = asignados.get(paciente.id);
    if (atencion && atencion.factura === elegida.rel.id) continue;
    filas.push({ estado: 'falta', paciente, atencion: null, otra: atencion ? atencion.factura : null });
  }
  const fechaDe = f => (f.paciente ? f.paciente.fecha : f.atencion.fila.fechaCirugia) || '';
  return filas.sort((x, y) => fechaDe(x).localeCompare(fechaDe(y)));
}

function sumaValores(filas) {
  return filas.reduce((suma, f) => suma + (f.atencion ? f.atencion.fila.total || 0 : 0), 0);
}

// ===================== DIBUJO =====================
function renderComparar() {
  const elegida = relacionElegida();
  document.getElementById('cmpVacio').hidden = !!elegida;
  document.getElementById('cmpContenido').hidden = !elegida;
  if (!elegida) {
    document.getElementById('cmpTiles').innerHTML = '';
    return;
  }
  COMPARAR_REL = elegida.rel.id;

  const sel = document.getElementById('cmpRelacion');
  sel.innerHTML = relacionesParaComparar()
    .map(x => `<option value="${esc(x.rel.id)}">${esc(nombreFactura(x.rel.id))} · ${esc(x.rel.periodo)}</option>`).join('');
  sel.value = elegida.rel.id;

  renderLigarFactura(elegida);

  const filas = filasComparativo(elegida);
  const porEstado = estado => filas.filter(f => f.estado === estado);
  const coinciden = porEstado('coincide');
  const faltan = porEstado('falta');
  const sobran = porEstado('sobra');
  const digitados = coinciden.length + faltan.length;

  document.getElementById('cmpTiles').innerHTML = `
    <div class="tile"><div class="label">✓ Coinciden</div><div class="value">${coinciden.length}</div><div class="acum">${cop(sumaValores(coinciden))}</div></div>
    <div class="tile flag"><div class="label">✗ Faltan en la relación</div><div class="value">${faltan.length}</div><div class="acum">digitados y no relacionados</div></div>
    <div class="tile flag"><div class="label">+ De más en la relación</div><div class="value">${sobran.length}</div><div class="acum">${cop(sumaValores(sobran))}</div></div>
    <div class="tile"><div class="label">Liquidación</div><div class="value">${copShort(elegida.rel.liquidacion || 0)}</div><div class="acum">${coinciden.length + sobran.length} en relación · ${digitados} digitados</div></div>`;

  const conteo = { '': filas.length, coincide: coinciden.length, falta: faltan.length, sobra: sobran.length };
  document.querySelectorAll('#cmpFiltros [data-filtro]').forEach(btn => {
    const filtro = btn.dataset.filtro;
    btn.setAttribute('aria-pressed', filtro === COMPARAR_FILTRO ? 'true' : 'false');
    btn.querySelector('.cuenta').textContent = conteo[filtro];
  });

  const visibles = COMPARAR_FILTRO ? porEstado(COMPARAR_FILTRO) : filas;
  const lista = document.getElementById('cmpFilas');
  lista.innerHTML = visibles.length ? '' : '<div class="empty-list">No hay pacientes en este grupo.</div>';
  for (const f of visibles) lista.appendChild(filaComparativoHTML(f));
  document.getElementById('cmpTotal').innerHTML =
    `Valor de las filas mostradas: <b class="mono">${cop(sumaValores(visibles))}</b>`;
}

function filaComparativoHTML(f) {
  const { paciente: p, atencion: a } = f;
  const estado = COMPARAR_ESTADOS[f.estado];
  const row = document.createElement('div');
  row.className = `crow ${f.estado}`;

  const digitado = p
    ? `<b>${esc(p.nombre)} ${esc(p.apellidos || '')}</b><span>${fechaCorta(p.fecha)}${p.empresa ? ' · ' + esc(p.empresa) : ''}</span>`
    : '<span class="cmp-nada">— No está digitado —</span>';

  let relacion;
  if (a) {
    const dias = p && a.fila.fechaCirugia ? Math.abs(diasEntre(p.fecha, a.fila.fechaCirugia)) : 0;
    const fecha = dias
      ? `<em class="cmp-dif" title="La fecha digitada es distinta">${esc(fechaCorta(a.fila.fechaCirugia))} (${dias} día${dias > 1 ? 's' : ''} de diferencia)</em>`
      : esc(fechaCorta(a.fila.fechaCirugia));
    relacion = `<b>${esc(a.fila.paciente)}</b><span>${fecha}${a.fila.aseguradora ? ' · ' + esc(a.fila.aseguradora) : ''}</span>`;
  } else {
    relacion = `<span class="cmp-nada">— No está en esta relación —${f.otra ? `<br>Quedó en ${esc(nombreFactura(f.otra))}` : ''}</span>`;
  }

  row.innerHTML = `
    <div class="cmp-estado"><span class="cmp-icono" aria-hidden="true">${estado.icono}</span><span>${estado.texto}</span></div>
    <div class="cmp-lado"><div class="cmp-etq">Digitado</div>${digitado}</div>
    <div class="cmp-lado"><div class="cmp-etq">Relación de la clínica</div>${relacion}</div>
    <div class="cmp-valor mono">${a ? cop(a.fila.total) : ''}</div>
    <div class="cmp-accion">${p ? '<button class="btn" type="button">Editar</button>' : ''}</div>`;

  if (p) {
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.addEventListener('click', () => editarPaciente(p.id));
    row.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === row) editarPaciente(p.id); });
  }
  return row;
}

// Ligar a mano: solo para relaciones sin factura, con las facturas que aun no tienen relacion.
function renderLigarFactura(elegida) {
  const ligar = document.getElementById('cmpLigar');
  ligar.hidden = !esSinFactura(elegida.rel.id);
  if (ligar.hidden) return;
  const libres = [...FACTURAS.entries()].filter(([num]) => !RELACIONES.has(num))
    .sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true }));
  document.getElementById('cmpLigarFactura').innerHTML = libres.length
    ? libres.map(([num, f]) => {
      const diferencia = Math.abs((f.total || 0) - elegida.rel.liquidacion);
      return `<option value="${esc(num)}">${esc(num)} · ${cop(f.total)} · ${diferencia <= 1 ? 'coincide' : 'diferencia ' + cop(diferencia)}</option>`;
    }).join('')
    : '<option value="">No hay facturas sin relación</option>';
  document.getElementById('cmpLigarBtn').disabled = !libres.length;
}

// ===================== EXCEL =====================
function exportarComparativo() {
  const elegida = relacionElegida();
  if (!elegida) return;
  const filas = filasComparativo(elegida).map(f => {
    const { paciente: p, atencion: a } = f;
    return {
      ESTADO: COMPARAR_ESTADOS[f.estado].texto,
      'FECHA DIGITADA': p ? fechaCorta(p.fecha) : '',
      'PACIENTE DIGITADO': p ? `${p.nombre} ${p.apellidos || ''}`.trim() : '',
      'ASEGURADORA DIGITADA': p ? p.empresa || '' : '',
      'FECHA RELACION': a ? fechaCorta(a.fila.fechaCirugia) : '',
      'PACIENTE RELACION': a ? a.fila.paciente : '',
      'ASEGURADORA RELACION': a ? a.fila.aseguradora : '',
      ADMISION: a ? a.fila.admision : '',
      VALOR: a ? a.fila.total : '',
      NOTA: f.otra ? `Quedó en ${nombreFactura(f.otra)}` : '',
    };
  });
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(filas), 'Comparativo');
  const nombre = nombreFactura(elegida.rel.id).replace(/[^\wÁÉÍÓÚÑáéíóúñ -]/g, '').trim();
  XLSX.writeFile(wb, `Comparativo ${nombre} ${hoyISO()}.xlsx`);
}

// ===================== EVENTOS =====================
document.getElementById('cmpRelacion').addEventListener('change', e => {
  COMPARAR_REL = e.target.value;
  renderComparar();
});
document.querySelectorAll('#cmpFiltros [data-filtro]').forEach(btn => btn.addEventListener('click', () => {
  COMPARAR_FILTRO = btn.dataset.filtro;
  renderComparar();
}));
document.getElementById('cmpExport').addEventListener('click', exportarComparativo);
document.getElementById('cmpLigarBtn').addEventListener('click', () =>
  ligarRelacionAFactura(COMPARAR_REL, document.getElementById('cmpLigarFactura').value));
