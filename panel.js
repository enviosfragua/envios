(function () {
  'use strict';
  const $ = selector => document.querySelector(selector);
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const normalized = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  // Vista de la respuesta actual en memoria. No se guarda información de guías en el navegador.
  let guides = new Map();
  let busy = false;
  let connected = false;
  let pendingDelete = '';
  let notifyTimer;
  let modals;
  let refreshPromise = null;
  let lastTrackingTerm = '';
  let guidesLoaded = false;
  let notificationAudio = null;
  let qrCameraStream = null;
  let qrScanTimer = 0;
  let qrDetector = null;
  let qrFallbackCanvas = null;
  const views = {home:{hash:'inicio',title:'Inicio',heading:'home-heading'},guides:{hash:'guias',title:'Guías enviadas',heading:'guides-heading'},form:{hash:'nuevo-envio',title:'Formulario de envío',heading:'form-heading'},tracking:{hash:'seguimiento',title:'Seguimiento de guía',heading:'tracking-heading'}};

  function switchView(name, focus = true, updateHash = true) {
    if (!views[name]) name = 'home';
    if (name !== 'tracking') stopQrScanner();
    for (const key of Object.keys(views)) $('#view-' + key).hidden = key !== name;
    document.querySelectorAll('.panel-nav').forEach(button => {
      const selected = button.dataset.panel === name;
      button.classList.toggle('active',selected);
      if (selected) button.setAttribute('aria-current','page'); else button.removeAttribute('aria-current');
    });
    $('#view-title').textContent = views[name].title;
    document.title = views[name].title + ' | Fragua';
    if (updateHash && window.location.hash !== '#' + views[name].hash) history.pushState(null,'','#' + views[name].hash);
    closeSidebar();
    if (focus) { $('#' + views[name].heading).focus({preventScroll:true}); window.scrollTo({top:0,behavior:'smooth'}); }
  }
  function routeFromHash() {
    const hash = window.location.hash.slice(1);
    return Object.keys(views).find(key => views[key].hash === hash) || 'home';
  }
  function initNavigation() {
    $('#overview-metrics').appendChild($('#overview-statistics'));
    $('#form-content').appendChild($('#shipping-form-section'));
    $('#guides-content').appendChild($('#guides-section'));
    $('#operations-layout').remove();
    document.querySelectorAll('[data-panel]').forEach(button => button.addEventListener('click',() => {
      if (button.dataset.new === 'true') resetForm();
      switchView(button.dataset.panel);
    }));
    window.addEventListener('popstate',() => switchView(routeFromHash(),false,false));
    window.addEventListener('hashchange',() => switchView(routeFromHash(),false,false));
    switchView(routeFromHash(),false,false);
  }

  function status(message, state) {
    $('#connection-status').textContent = message;
    $('#connection-status').dataset.state = state;
  }
  function notify(message, error = false) {
    const node = $('#notify-chip');
    node.textContent = message;
    node.className = 'notify-chip show ' + (error ? 'notify-error' : 'notify-success');
    clearTimeout(notifyTimer);
    notifyTimer = setTimeout(() => node.classList.remove('show'), 6500);
  }
  function enableNotificationSound() {
    if (notificationAudio) return;
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    try {
      notificationAudio = new AudioContextClass();
      notificationAudio.resume().catch(() => {});
    } catch (_) { notificationAudio = null; }
  }
  function playNotificationSound() {
    if (!notificationAudio || notificationAudio.state === 'closed') return;
    notificationAudio.resume().then(() => {
      const now = notificationAudio.currentTime;
      [740, 980].forEach((frequency, index) => {
        const oscillator = notificationAudio.createOscillator();
        const gain = notificationAudio.createGain();
        const start = now + index * 0.13;
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.exponentialRampToValueAtTime(0.12, start + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
        oscillator.connect(gain);
        gain.connect(notificationAudio.destination);
        oscillator.start(start);
        oscillator.stop(start + 0.2);
      });
    }).catch(() => {});
  }
  function loading(show, message = 'Conectando con Fragua…') {
    $('#op-loading-msg').textContent = message;
    $('#op-loading').classList.toggle('d-none', !show);
    $('#op-loading').setAttribute('aria-hidden', String(!show));
    $('#app-root').setAttribute('aria-busy', String(show));
  }
  async function run(message, action) {
    if (busy) return;
    busy = true;
    $('#save-result').hidden = true;
    loading(true, message);
    try {
      if (refreshPromise) await refreshPromise.catch(() => {});
      return await action();
    }
    catch (err) {
      const outcome = $('#save-result');
      outcome.hidden = false;
      outcome.textContent = err.message;
      outcome.className = 'save-result save-result-warning';
      notify(err.message, true);
    }
    finally { busy = false; loading(false); }
  }
  function guideById(id) {
    const guide = guides.get(String(id));
    if (!guide) throw new Error('La guía ya no está disponible. Actualiza el panel.');
    return structuredClone(guide);
  }
  function parseItems(raw) {
    if (Array.isArray(raw)) return raw.filter(item => item && typeof item === 'object');
    try { const parsed = JSON.parse(raw || '[]'); if (Array.isArray(parsed)) return parsed.filter(item => item && typeof item === 'object'); } catch (_) {}
    return String(raw || '').split('|').map(text => text.trim()).filter(Boolean).map(text => {
      const match = text.match(/^(.*) x(\d+(?:\.\d+)?)$/);
      return { descripcion: match ? match[1] : text, cantidad: match ? Number(match[2]) : 1, peso: null, valor: null };
    });
  }
  function mapGuide(row) {
    return { id:String(row.Numero), numero:String(row.Numero), remitente:row.Remitente || '', destinatario:row.Destinatario || '', direccion:row.Direccion || '', correoDestinatarios:row.CorreoDestinatarios || '', peso:row.Peso ?? '', estado:row.Estado || '', obs:row.Observaciones || '', created_at:row.Fecha || '', pedidos:parseItems(row.Pedidos), notification:row.Notificacion || '', notificationError:row.NotificacionError || '', notifiedAt:row.NotificadoEn || '', updated_at:String(row.ActualizadoEn || ''), departure:row.SalidaEn || '', firmaEntrega:row.FirmaEntrega || '', recibidoPor:row.RecibidoPor || '', entregadoPor:row.EntregadoPor || '', entregadoEn:row.EntregadoEn || '', puedeFirmar:Boolean(row.PuedeFirmar) };
  }
  function serialize(guide) {
    return { Numero:guide.numero, Remitente:guide.remitente, Destinatario:guide.destinatario, Direccion:guide.direccion, CorreoDestinatarios:guide.correoDestinatarios || '', Peso:guide.peso, Estado:guide.estado, Observaciones:guide.obs, Fecha:guide.created_at || new Date().toISOString(), Pedidos:JSON.stringify(guide.pedidos || []), ActualizadoEn:guide.updated_at || '' };
  }
  async function reloadGuides() {
    if (refreshPromise) return refreshPromise;
    refreshPromise = loadGuides();
    try { return await refreshPromise; }
    finally { refreshPromise = null; }
  }
  async function loadGuides() {
    status('Consultando guías…', 'loading');
    try {
      const result = await FraguaAPI.request('search');
      if (!Array.isArray(result.data)) throw new Error('El servicio no devolvió una lista de guías válida.');
      const previous = guides;
      const refreshed = new Map(result.data.filter(row => row.Numero).map(row => { const guide = mapGuide(row); return [guide.id, guide]; }));
      if (guidesLoaded && !busy) {
        const changed = [...refreshed.values()].filter(guide => !previous.has(guide.id) || previous.get(guide.id).updated_at !== guide.updated_at);
        if (changed.length) {
          playNotificationSound();
          notify(changed.length === 1 ? 'La guía ' + changed[0].numero + ' tiene una actualización.' : changed.length + ' guías tienen actualizaciones.');
        }
      }
      guides = refreshed;
      guidesLoaded = true;
      connected = true;
      render();
      const current = $('#ficha-container').dataset.current;
      if ($('#modalFicha').classList.contains('show') && !$('#modalItem').classList.contains('show')) {
        if (guides.has(current)) showGuide(current);
        else modals.ficha.hide();
      }
      status('En línea · ' + new Date().toLocaleTimeString('es-CO', {hour:'2-digit', minute:'2-digit'}), 'connected');
      $('#guides-source').textContent = guides.size + ' guía(s) registradas. El panel se actualiza automáticamente cada 30 segundos.';
    } catch (err) {
      connected = false;
      status('Servicio no disponible', 'offline');
      $('#guides-source').textContent = 'No se puede guardar sin conexión. El panel reintentará la consulta automáticamente.';
      throw err;
    }
  }
  async function autoRefresh() {
    if (busy || refreshPromise || document.hidden || navigator.onLine === false || !FraguaAPI.hasSession()) return;
    try { await reloadGuides(); }
    catch (_) { /* El estado de conexión informa el fallo; se reintenta en el siguiente ciclo. */ }
  }
  function badge(state) {
    const n = normalized(state);
    const cls = n === 'entregado' ? 'status-ent' : n.includes('transito') ? 'status-trans' : 'status-pend';
    return '<span class="badge-status ' + cls + '">' + esc(state || 'Sin estado') + '</span>';
  }
  function render() {
    const q = normalized($('#search').value);
    const state = normalized($('#filter-estado').value);
    const all = [...guides.values()];
    FraguaDashboard.render(all);
    const filtered = all.filter(g => (!q || normalized([g.numero,g.remitente,g.destinatario,g.direccion].join(' ')).includes(q)) && (!state || normalized(g.estado) === state)).reverse();
    $('#count-filtered').textContent = filtered.length;
    $('#body-guias').innerHTML = filtered.length ? filtered.map(g => `<tr><td class="mono">${esc(g.numero)}</td><td>${esc(g.remitente)}</td><td>${esc(g.destinatario)}</td><td>${esc(g.peso || '—')}</td><td>${badge(g.estado)}</td><td class="text-end"><div class="btn-group"><button class="btn btn-sm btn-light" data-action="view" data-id="${esc(g.id)}" aria-label="Ver guía"><i class="bi bi-eye"></i></button><button class="btn btn-sm btn-ghost" data-action="edit" data-id="${esc(g.id)}" aria-label="Editar guía"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-danger" data-action="delete" data-id="${esc(g.id)}" aria-label="Eliminar guía"><i class="bi bi-trash"></i></button></div></td></tr>`).join('') : '<tr><td colspan="6"><div class="empty-state">No hay guías para mostrar.</div></td></tr>';
    $('#stat-total').textContent = all.length;
    $('#stat-pend').textContent = all.filter(g => normalized(g.estado) === 'pendiente').length;
    $('#stat-trans').textContent = all.filter(g => normalized(g.estado).includes('transito')).length;
    const delivered = all.filter(g => normalized(g.estado) === 'entregado').length;
    $('#stat-ent').textContent = delivered;
    const rate = all.length ? Math.round(delivered / all.length * 100) : 0;
    $('#stat-rate').textContent = rate + '%';
    $('#stat-rate-bar').style.width = rate + '%';
    $('#nav-guides-count').textContent = all.length;
    const recent = [...all].sort((a,b) => (Date.parse(b.created_at) || 0) - (Date.parse(a.created_at) || 0)).slice(0,5);
    $('#recent-guides').innerHTML = recent.length ? recent.map(g => `<button type="button" class="recent-row" data-guide="${esc(g.id)}"><span><strong>${esc(g.numero)}</strong><small>${esc(g.destinatario)}</small></span><span class="recent-destination"><i class="bi bi-geo-alt"></i> ${esc(g.direccion || 'Destino por confirmar')}</span>${badge(g.estado)}<i class="bi bi-arrow-up-right" aria-hidden="true"></i></button>`).join('') : '<div class="tracking-empty"><i class="bi bi-box-seam"></i><h3>Tu primera guía empieza con un envío.</h3><p>Usa Crear un envío para registrar tu primera guía.</p></div>';
  }
  let guidePreviewTimer = 0;
  let guidePreviewItems = [];
  function updateGuidePreview() {
    const frame = $('#guide-preview-frame');
    if (!frame || !window.GuiaImpresion) return;
    const read = id => String($('#' + id).value || '').trim();
    const previewGuide = {
      numero:read('guia-num') || 'FRG-AAAA-0001',
      remitente:read('guia-rem') || 'Nombre del remitente',
      destinatario:read('guia-dest') || 'Nombre del destinatario',
      direccion:read('guia-dir') || 'Dirección de entrega',
      estado:read('guia-estado') || 'Pendiente',
      peso:read('guia-peso'),
      obs:read('guia-obs') || 'Indicaciones para la entrega',
      created_at:new Date().toISOString(),
      pedidos:guidePreviewItems
    };
    try { GuiaImpresion.renderPreview(frame.contentDocument, previewGuide); }
    catch (_) { $('#guide-preview-frame').setAttribute('title','No se pudo cargar la vista previa de la guía'); }
  }
  function scheduleGuidePreview() {
    clearTimeout(guidePreviewTimer);
    guidePreviewTimer = setTimeout(updateGuidePreview, 100);
  }
  function resetForm() {
    $('#form-guia').reset();
    $('#guia-id').value = '';
    $('#guia-num').disabled = false;
    $('#shipping-form-title').textContent = 'Registrar un envío';
    guidePreviewItems = [];
    scheduleGuidePreview();
  }
  function editGuide(id) {
    const g = guideById(id);
    guidePreviewItems = g.pedidos || [];
    const fields = {id:g.id,num:g.numero,rem:g.remitente,dest:g.destinatario,dir:g.direccion,correo:g.correoDestinatarios,peso:g.peso,estado:g.estado,obs:g.obs};
    for (const [field,value] of Object.entries(fields)) $('#guia-' + field).value = value;
    $('#guia-num').disabled = true;
    $('#shipping-form-title').textContent = 'Editar guía ' + g.numero;
    scheduleGuidePreview();
    switchView('form');
    closeSidebar();
    window.scrollTo({top:0, behavior:'smooth'});
  }
  function renderItemCart(items, guideWeight) {
    const rows = Array.isArray(items) ? items : [];
    if (!rows.length) return '<div class="shipment-items-empty"><i class="bi bi-box-seam" aria-hidden="true"></i><span>Este envío aún no tiene productos.</span></div>';
    const units = rows.reduce((sum, item) => sum + (Number(item.cantidad) || 0), 0);
    const weightsKnown = rows.every(item => item.peso != null && item.peso !== '' && Number.isFinite(Number(item.peso)));
    const itemWeight = rows.reduce((sum, item) => sum + (Number(item.peso) || 0) * (Number(item.cantidad) || 1), 0);
    const declaredKnown = rows.every(item => item.valor != null && item.valor !== '' && Number.isFinite(Number(item.valor)));
    const declared = rows.reduce((sum, item) => sum + (Number(item.valor) || 0), 0);
    const weightText = guideWeight !== '' && guideWeight != null ? Number(guideWeight).toLocaleString('es-CO') + ' kg' : weightsKnown ? itemWeight.toLocaleString('es-CO') + ' kg' : 'Parcial';
    const rowsHtml = rows.map((item,index) => `<article class="shipment-item-card"><div class="shipment-item-card-top"><div><span class="shipment-item-index">ARTÍCULO ${String(index + 1).padStart(2,'0')}</span><strong>${esc(item.descripcion || 'Artículo sin nombre')}</strong></div><div class="btn-group shipment-item-actions"><button class="btn btn-sm btn-light" data-item-action="edit" data-idx="${index}" aria-label="Editar pedido"><i class="bi bi-pencil"></i></button><button class="btn btn-sm btn-danger" data-item-action="delete" data-idx="${index}" aria-label="Eliminar pedido"><i class="bi bi-trash"></i></button></div></div><div class="shipment-item-metrics"><span><small>Cantidad</small><b>${esc(item.cantidad ?? 1)}</b></span><span><small>Peso por unidad</small><b>${item.peso == null || item.peso === '' ? 'No informado' : esc(item.peso) + ' kg'}</b></span><span><small>Valor declarado</small><b>${item.valor == null || item.valor === '' ? 'No informado' : '$ ' + Number(item.valor).toLocaleString('es-CO')}</b></span></div></article>`).join('');
    return `<section class="shipment-items-cart"><div class="shipment-items-heading"><div><span>DETALLE DEL ENVÍO</span><strong>${rows.length} ${rows.length === 1 ? 'producto' : 'productos'}</strong></div><span class="shipment-items-unit-count">${units} unidades</span></div><div class="shipment-items-list">${rowsHtml}</div><footer class="shipment-items-totals"><span><small>Peso total</small><b>${weightText}</b></span><span><small>Total declarado</small><b>${declaredKnown ? '$ ' + declared.toLocaleString('es-CO') : 'Parcial'}</b></span></footer></section>`;
  }
  function showGuide(id) {
    const g = guideById(id);
    $('#ficha-container').dataset.current = g.id;
    $('#ficha-qr').innerHTML = GuiaImpresion.qrMarkup(g);
    $('#ficha-num').textContent = g.numero;
    $('#ficha-fecha').textContent = 'Creada: ' + (g.created_at ? new Date(g.created_at).toLocaleString('es-CO') : '—');
    for (const [field,value] of Object.entries({rem:g.remitente,dest:g.destinatario,dir:g.direccion,obs:g.obs,peso:g.peso})) $('#ficha-' + field).textContent = value || '—';
    $('#ficha-estado').innerHTML = badge(g.estado);
    $('#email-status').textContent = g.notification === 'Enviada' ? 'Correo enviado a ' + (g.correoDestinatarios || 'los destinatarios indicados') : 'Correo pendiente de envío' + (g.notificationError ? ': ' + g.notificationError : '');
    $('#items-list').innerHTML = renderItemCart(g.pedidos, g.peso);
  }
  function assertOnline() {
    if (!connected || navigator.onLine === false) throw new Error('Espera a que se restablezca la conexión antes de guardar. El panel se actualiza automáticamente.');
  }
  async function saveGuide(g, mode) {
    assertOnline();
    const result = await FraguaAPI.request('upsert', {mode, guia:JSON.stringify(serialize(g))});
    if (result.notification && result.notification.sent && !result.notification.alreadySent) playNotificationSound();
    let refreshed = true;
    try { await reloadGuides(); } catch (_) { refreshed = false; }
    let message;
    let warning = false;
    if (!result.notification) {
      message = 'Guía guardada, pero el servicio no informó el resultado del correo. Actualiza la implementación de Apps Script con el código actual.';
      warning = true;
    } else if (!result.notification.sent) {
      message = 'Guía guardada en línea. El correo NO se envió: ' + (result.notification.error || 'Revisa los permisos del remitente en Apps Script.');
      warning = true;
    } else if (result.notification.alreadySent) {
      message = 'Guía guardada. Este estado ya fue notificado por correo.';
    } else {
      message = 'Guía guardada y correo enviado a ' + result.notification.to + '.';
    }
    if (!refreshed) { message += ' El panel reintentará la consulta automáticamente.'; warning = true; }
    const outcome = $('#save-result');
    outcome.hidden = false;
    outcome.textContent = message;
    outcome.className = 'save-result ' + (warning ? 'save-result-warning' : 'save-result-success');
    notify(message, warning);
    return refreshed;
  }
  async function saveGuideForm(event) {
    event.preventDefault();
    if (!$('#form-guia').reportValidity()) return;
    await run('Guardando guía y verificando la notificación…', async () => {
      const id = $('#guia-id').value;
      const g = id ? guideById(id) : {pedidos:[]};
      Object.assign(g, {numero:$('#guia-num').value.trim(),remitente:$('#guia-rem').value.trim(),destinatario:$('#guia-dest').value.trim(),direccion:$('#guia-dir').value.trim(),correoDestinatarios:$('#guia-correo').value.trim(),peso:$('#guia-peso').value,estado:$('#guia-estado').value,obs:$('#guia-obs').value});
      await saveGuide(g, id ? 'update' : 'create');
      resetForm();
      switchView('guides');
    });
  }
  function requestDelete(id) {
    pendingDelete = String(id);
    $('#delete-modal-message').textContent = '¿Eliminar la guía ' + id + ' del servicio? Esta acción no se puede deshacer.';
    modals.delete.show();
  }
  async function deleteGuide() {
    if (!pendingDelete) return;
    const id = pendingDelete;
    await run('Eliminando guía en línea…', async () => {
      assertOnline();
      await FraguaAPI.request('delete', {numero:id});
      pendingDelete = '';
      modals.delete.hide();
      modals.ficha.hide();
      try { await reloadGuides(); notify('Guía eliminada del servicio.'); }
      catch (_) { notify('Guía eliminada. Actualiza la lista para ver los cambios.', true); }
    });
  }
  function editItem(index) {
    const g = guideById($('#ficha-container').dataset.current);
    const item = index == null ? null : g.pedidos[index];
    $('#form-item').reset();
    $('#item-id').value = item ? index : '';
    if (item) for (const [field,value] of Object.entries({desc:item.descripcion,cant:item.cantidad,valor:item.valor,peso:item.peso})) $('#item-' + field).value = value ?? '';
    $('#modalItem .modal-title').textContent = item ? 'Editar pedido' : 'Agregar pedido';
    modals.item.show();
  }
  async function saveItem(event) {
    event.preventDefault();
    if (!$('#form-item').reportValidity()) return;
    await run('Guardando detalle del envío…', async () => {
      const g = guideById($('#ficha-container').dataset.current);
      const item = {descripcion:$('#item-desc').value.trim(),cantidad:Number($('#item-cant').value),peso:$('#item-peso').value === '' ? null : Number($('#item-peso').value),valor:$('#item-valor').value === '' ? null : Number($('#item-valor').value)};
      const index = $('#item-id').value;
      if (index === '') g.pedidos.push(item); else g.pedidos[Number(index)] = item;
      const refreshed = await saveGuide(g, 'update');
      modals.item.hide();
      if (refreshed) showGuide(g.id);
    });
  }
  async function removeItem(index) {
    if (!confirm('¿Eliminar este pedido del envío?')) return;
    await run('Actualizando contenido del envío…', async () => {
      const g = guideById($('#ficha-container').dataset.current);
      g.pedidos.splice(index,1);
      if (await saveGuide(g, 'update')) showGuide(g.id);
    });
  }
  async function sendNotification() {
    await run('Enviando notificación a los destinatarios de la guía…', async () => {
      assertOnline();
      const id = $('#ficha-container').dataset.current;
      const result = await FraguaAPI.request('notify', {numero:id, force:'true'});
      await reloadGuides();
      showGuide(id);
      if (!result.notification.sent) throw new Error('El correo quedó pendiente: ' + result.notification.error);
      notify('Notificación enviada a ' + result.notification.to + '.');
    });
  }
  function closeSidebar() {
    document.body.classList.remove('sidebar-open');
    $('#btn-mobile-menu').setAttribute('aria-expanded','false');
  }
  async function trackGuide(event) {
    event.preventDefault();
    const term = $('#tracking-number').value.trim();
    if (!term) return;
    $('#tracking-result').innerHTML = '';
    await run('Consultando el estado de tu envío…',async () => {
      const result = await FraguaAPI.request('track',{numero:term});
      if (!Array.isArray(result.data)) throw new Error('El servicio no devolvió un resultado válido.');
      lastTrackingTerm = term;
      renderTrackingResults(result.data.filter(row => row.Numero).map(mapGuide));
    });
  }
  function renderTrackingResults(results) {
      if (!results.length) {
        $('#tracking-result').innerHTML = '<div class="tracking-empty"><i class="bi bi-search"></i><h3>No encontramos esa guía.</h3><p>Revisa el número e intenta nuevamente.</p></div>';
        return;
      }
      $('#tracking-result').innerHTML = results.map(g => {
        const current = normalized(g.estado).trim();
        const stage = current === 'entregado' ? 2 : current.includes('transito') ? 1 : current === 'pendiente' ? 0 : -1;
        const steps = ['Registro','En tránsito','Entregado'].map((label,index) => `<div class="tracking-step${index < stage ? ' completed' : ''}${index === stage ? ' current' : ''}"${index === stage ? ' aria-current="step"' : ''}><i class="bi ${index < stage ? 'bi-check-circle-fill' : index === stage ? 'bi-record-circle' : 'bi-circle'}" aria-hidden="true"></i>${label}</div>`).join('');
        return `<article class="tracking-card"><header><div><span class="section-eyebrow">NÚMERO DE GUÍA</span><h3>${esc(g.numero)}</h3></div>${badge(g.estado)}</header><div class="tracking-steps" aria-label="Estado actual del envío">${steps}</div>${FraguaJourney.render(g)}<div class="tracking-detail"><div><small>REMITENTE</small><p>${esc(g.remitente || 'No informado')}</p></div><div><small>DESTINATARIO</small><p>${esc(g.destinatario || 'No informado')}</p></div><div><small>DIRECCIÓN DE ENTREGA</small><p>${esc(g.direccion || 'No informada')}</p></div><div><small>OBSERVACIONES</small><p>${esc(g.obs || 'Sin observaciones')}</p></div></div></article>`;
      }).join('');
      results.forEach((guide,index) => {
        const card = $('#tracking-result').children[index];
        if (card) card.insertAdjacentHTML('beforeend',deliverySection(guide,index));
      });
      initializeSignaturePads();
      FraguaJourney.update($('#tracking-result'));
  }
  function deliverySection(guide,index) {
    if (guide.firmaEntrega) {
      const deliveredAt = guide.entregadoEn ? new Date(guide.entregadoEn).toLocaleString('es-CO') : 'Fecha no disponible';
      return `<section class="delivery-proof-card"><div class="delivery-proof-heading"><i class="bi bi-patch-check-fill" aria-hidden="true"></i><div><strong>Entrega firmada</strong><span>Estado guardado: Entregado</span></div></div><div class="delivery-proof-meta"><span>Recibido por <b>${esc(guide.recibidoPor || 'No informado')}</b></span><span>Registrado por <b>${esc(guide.entregadoPor || '—')}</b> · ${esc(deliveredAt)}</span></div><img class="delivery-saved-signature" src="${esc(guide.firmaEntrega)}" alt="Firma de ${esc(guide.recibidoPor || 'quien recibió el envío')}"></section>`;
    }
    if (!guide.puedeFirmar) return '';
    return `<section class="delivery-sign-card"><header><div><span class="section-eyebrow">CONFIRMACIÓN DE ENTREGA</span><h3>Firma de quien recibe</h3><p>Al guardar la firma, la guía quedará marcada como Entregada.</p></div><i class="bi bi-pen" aria-hidden="true"></i></header><label class="delivery-recipient-label" for="delivery-recipient-${index}">Nombre de quien recibe</label><input class="form-control delivery-recipient-name" id="delivery-recipient-${index}" maxlength="120" required placeholder="Escribe el nombre completo"><div class="delivery-signature-label"><span>Firma dentro del recuadro</span><button type="button" class="btn btn-sm btn-light" data-clear-signature="${index}"><i class="bi bi-eraser" aria-hidden="true"></i> Limpiar</button></div><canvas class="delivery-signature-pad" width="700" height="180" data-signature-canvas="${index}" aria-label="Área para dibujar la firma"></canvas><div class="delivery-sign-actions"><span>La firma y la fecha se guardarán en la guía.</span><button type="button" class="btn btn-primary" data-save-delivery="${esc(guide.numero)}" data-signature-index="${index}"><i class="bi bi-check2-circle" aria-hidden="true"></i> Guardar firma y entrega</button></div></section>`;
  }
  function initializeSignaturePads() {
    document.querySelectorAll('.delivery-signature-pad').forEach(canvas => {
      if (canvas.dataset.initialized === 'true') return;
      canvas.dataset.initialized = 'true';
      const context = canvas.getContext('2d');
      let drawing = false;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.lineWidth = 3;
      context.strokeStyle = '#12233e';
      const point = event => {
        const rect = canvas.getBoundingClientRect();
        return {x:(event.clientX - rect.left) * canvas.width / rect.width,y:(event.clientY - rect.top) * canvas.height / rect.height};
      };
      canvas.addEventListener('pointerdown',event => {
        event.preventDefault();
        drawing = true;
        canvas.dataset.hasInk = 'true';
        canvas.setPointerCapture(event.pointerId);
        const p = point(event);
        context.beginPath();
        context.moveTo(p.x,p.y);
        context.lineTo(p.x + .1,p.y + .1);
        context.stroke();
      });
      canvas.addEventListener('pointermove',event => {
        if (!drawing) return;
        const p = point(event);
        context.lineTo(p.x,p.y);
        context.stroke();
      });
      const stop = () => { drawing = false; context.closePath(); };
      canvas.addEventListener('pointerup',stop);
      canvas.addEventListener('pointercancel',stop);
    });
  }
  async function saveDeliverySignature(button) {
    const index = button.dataset.signatureIndex;
    const card = button.closest('.delivery-sign-card');
    const canvas = card && card.querySelector(`[data-signature-canvas="${index}"]`);
    const receiver = card && card.querySelector('.delivery-recipient-name');
    if (!canvas || !receiver || !receiver.value.trim()) { notify('Escribe el nombre de quien recibe.',true); return; }
    if (canvas.dataset.hasInk !== 'true') { notify('Agrega la firma antes de guardar.',true); return; }
    const signature = canvas.toDataURL('image/png');
    if (signature.length > 40000) { notify('La firma quedó muy grande. Intenta firmar de nuevo con trazos más simples.',true); return; }
    await run('Guardando firma y confirmación de entrega…',async () => {
      const numero = button.dataset.saveDelivery;
      await FraguaAPI.request('sign-delivery',{numero,recibidoPor:receiver.value.trim(),firma:signature});
      const result = await FraguaAPI.request('track',{numero});
      const guide = (result.data || []).map(mapGuide);
      renderTrackingResults(guide);
      notify('Firma guardada y guía marcada como Entregada.');
    });
  }
  function guideNumberFromQr(value) {
    const raw = String(value || '').trim();
    try {
      const url = new URL(raw);
      const numero = url.searchParams.get('numero') || url.searchParams.get('q');
      if (numero) return numero.trim();
    } catch (_) {}
    const match = raw.match(/(?:GUIA|GU[IÍ]A)\s*[:=]\s*([A-Za-z0-9_.-]+)/i);
    if (match) return match[1];
    return /^[A-Za-z0-9][A-Za-z0-9_.-]{2,79}$/.test(raw) ? raw : '';
  }
  async function startQrScanner() {
    const panel = $('#tracking-qr-scanner');
    const message = $('#tracking-qr-message');
    panel.hidden = false;
    if (!window.isSecureContext) {
      message.textContent = 'La cámara en vivo requiere abrir el sitio con HTTPS. También puedes tomar una foto del QR.';
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      message.textContent = 'Este navegador no permite cámara en vivo en esta ventana. Usa Abrir en Chrome o toca Tomar foto del QR.';
      return;
    }
    try {
      qrDetector = null;
      if ('BarcodeDetector' in window) {
        try { qrDetector = new window.BarcodeDetector({formats:['qr_code']}); } catch (_) { qrDetector = null; }
      }
      message.textContent = 'Solicitando permiso para abrir la cámara...';
      try {
        qrCameraStream = await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
      } catch (cameraError) {
        if (!cameraError || !['OverconstrainedError','NotFoundError'].includes(cameraError.name)) throw cameraError;
        qrCameraStream = await navigator.mediaDevices.getUserMedia({video:true,audio:false});
      }
      const video = $('#tracking-qr-video');
      video.srcObject = qrCameraStream;
      await video.play();
      if (!qrDetector && typeof window.jsQR !== 'function') throw new Error('La cámara abrió, pero no cargó el lector QR. Revisa la conexión a internet y vuelve a intentar.');
      message.textContent = 'Apunta la cámara al código QR.';
      scanQrFrame();
    } catch (error) {
      releaseQrCamera();
      message.textContent = error && error.name === 'NotAllowedError' ? 'El navegador bloqueó la cámara. Activa el permiso de Cámara para este sitio y vuelve a intentar.' : error && error.name === 'NotFoundError' ? 'No se encontró una cámara disponible en este dispositivo.' : error && error.message ? error.message : 'No se pudo abrir la cámara. Revisa el permiso del navegador.';
    }
  }
  async function scanQrFrame() {
    if (!qrCameraStream) return;
    try {
      const video = $('#tracking-qr-video');
      let rawValue = '';
      if (qrDetector) {
        const codes = await qrDetector.detect(video);
        if (codes.length) rawValue = codes[0].rawValue;
      } else if (video.videoWidth && video.videoHeight && typeof window.jsQR === 'function') {
        if (!qrFallbackCanvas) qrFallbackCanvas = document.createElement('canvas');
        const scale = Math.min(1,720 / video.videoWidth);
        qrFallbackCanvas.width = Math.round(video.videoWidth * scale);
        qrFallbackCanvas.height = Math.round(video.videoHeight * scale);
        const context = qrFallbackCanvas.getContext('2d',{willReadFrequently:true});
        context.drawImage(video,0,0,qrFallbackCanvas.width,qrFallbackCanvas.height);
        const image = context.getImageData(0,0,qrFallbackCanvas.width,qrFallbackCanvas.height);
        const code = window.jsQR(image.data,image.width,image.height,{inversionAttempts:'dontInvert'});
        if (code) rawValue = code.data;
      }
      if (rawValue) {
        const numero = guideNumberFromQr(rawValue);
        if (numero) {
          $('#tracking-number').value = numero;
          stopQrScanner();
          $('#tracking-form').requestSubmit();
          return;
        }
        $('#tracking-qr-message').textContent = 'Ese código no contiene un número de guía de Fragua.';
      }
    } catch (_) {}
    qrScanTimer = setTimeout(scanQrFrame,220);
  }
  function readQrPhoto(event) {
    const file = event.target.files && event.target.files[0];
    event.target.value = '';
    if (!file) return;
    if (typeof window.jsQR !== 'function') { notify('No se cargó el lector QR. Revisa la conexión e intenta de nuevo.',true); return; }
    const image = new Image();
    const imageUrl = URL.createObjectURL(file);
    image.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const scale = Math.min(1,1600 / Math.max(image.naturalWidth,image.naturalHeight));
        canvas.width = Math.max(1,Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1,Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d',{willReadFrequently:true});
        context.drawImage(image,0,0,canvas.width,canvas.height);
        const pixels = context.getImageData(0,0,canvas.width,canvas.height);
        const code = window.jsQR(pixels.data,pixels.width,pixels.height);
        const numero = code && guideNumberFromQr(code.data);
        if (!numero) { notify('No se encontró un número de guía en la foto. Enfoca mejor el QR e intenta de nuevo.',true); return; }
        $('#tracking-number').value = numero;
        $('#tracking-form').requestSubmit();
      } catch (_) { notify('No se pudo leer la foto del QR. Intenta tomarla otra vez.',true); }
      finally { URL.revokeObjectURL(imageUrl); }
    };
    image.onerror = () => { URL.revokeObjectURL(imageUrl); notify('No se pudo abrir la foto del QR.',true); };
    image.src = imageUrl;
  }
  function releaseQrCamera() {
    clearTimeout(qrScanTimer);
    qrScanTimer = 0;
    if (qrCameraStream) qrCameraStream.getTracks().forEach(track => track.stop());
    qrCameraStream = null;
    const video = $('#tracking-qr-video');
    if (video) video.srcObject = null;
  }
  function stopQrScanner() {
    releaseQrCamera();
    const panel = $('#tracking-qr-scanner');
    if (panel) panel.hidden = true;
  }
  function bind() {
    const on = (selector,event,handler) => $(selector).addEventListener(event,handler);
    on('#form-guia','submit',saveGuideForm);
    on('#form-guia','input',scheduleGuidePreview);
    on('#form-guia','change',scheduleGuidePreview);
    on('#form-guia','reset',() => setTimeout(scheduleGuidePreview,0));
    on('#form-item','submit',saveItem);
    on('#btn-reset','click',resetForm);
    on('#btn-new','click',() => {resetForm(); switchView('form');});
    on('#tracking-form','submit',trackGuide);
    on('#btn-start-qr-scan','click',startQrScanner);
    on('#btn-take-qr-photo','click',() => $('#tracking-qr-photo').click());
    on('#tracking-qr-photo','change',readQrPhoto);
    on('#btn-stop-qr-scan','click',stopQrScanner);
    on('#tracking-result','click',event => {
      const clearButton = event.target.closest('[data-clear-signature]');
      if (clearButton) {
        const canvas = clearButton.closest('.delivery-sign-card').querySelector(`[data-signature-canvas="${clearButton.dataset.clearSignature}"]`);
        const context = canvas.getContext('2d');
        context.clearRect(0,0,canvas.width,canvas.height);
        canvas.dataset.hasInk = 'false';
        return;
      }
      const saveButton = event.target.closest('[data-save-delivery]');
      if (saveButton) saveDeliverySignature(saveButton);
    });
    on('#recent-guides','click',event => {
      const button = event.target.closest('[data-guide]');
      if (!button) return;
      try { showGuide(button.dataset.guide); modals.ficha.show(); } catch (err) { notify(err.message,true); }
    });
    on('#search','input',render);
    on('#filter-estado','change',render);
    on('#btn-close-ficha','click',() => modals.ficha.hide());
    on('#btn-add-item','click',() => editItem(null));
    on('#btn-delete-guia','click',() => requestDelete($('#ficha-container').dataset.current));
    on('#delete-modal-confirm','click',deleteGuide);
    on('#btn-notify-shipment','click',sendNotification);
    const print = () => run('Preparando tu guía…', async () => {
      assertOnline();
      const id = $('#ficha-container').dataset.current;
      await reloadGuides();
      await GuiaImpresion.print(guideById(id));
    });
    on('#btn-print','click',print);
    on('#btn-export-pdf','click',print);
    on('#btn-logout','click',() => run('Cerrando sesión…',async () => {try {await FraguaAPI.logout();}finally{window.location.replace('login.html');}}));
    on('#body-guias','click',event => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      try {
        if (button.dataset.action === 'view') { showGuide(button.dataset.id); modals.ficha.show(); }
        if (button.dataset.action === 'edit') editGuide(button.dataset.id);
        if (button.dataset.action === 'delete') requestDelete(button.dataset.id);
      } catch (err) {notify(err.message,true);}
    });
    on('#items-list','click',event => {
      const button = event.target.closest('[data-item-action]');
      if (!button) return;
      if (button.dataset.itemAction === 'edit') editItem(Number(button.dataset.idx));
      else removeItem(Number(button.dataset.idx));
    });
    on('#btn-mobile-menu','click',() => {document.body.classList.toggle('sidebar-open');$('#btn-mobile-menu').setAttribute('aria-expanded',String(document.body.classList.contains('sidebar-open')));});
    on('#btn-mobile-close','click',closeSidebar);
    on('#mobile-menu-backdrop','click',closeSidebar);
    document.addEventListener('keydown',event => {if(event.key === 'Escape')closeSidebar();});
    window.addEventListener('offline',() => {connected=false;status('Sin conexión · guardado no disponible','offline');});
    window.addEventListener('online',autoRefresh);
    window.addEventListener('focus',autoRefresh);
    document.addEventListener('visibilitychange',() => {if (!document.hidden) autoRefresh();});
    window.addEventListener('fragua:session-expired',() => window.location.replace('login.html'));
  }
  document.addEventListener('DOMContentLoaded',async () => {
    if (!FraguaAPI.hasSession()) {window.location.replace('login.html');return;}
    document.addEventListener('pointerdown', enableNotificationSound, {once:true});
    document.addEventListener('keydown', enableNotificationSound, {once:true});
    modals = {item:new bootstrap.Modal($('#modalItem'),{backdrop:'static'}),ficha:new bootstrap.Modal($('#modalFicha')),delete:new bootstrap.Modal($('#modalDelete'),{backdrop:'static'})};
    initNavigation();
    bind();
    updateGuidePreview();
    const clock = () => {const now=new Date();$('#live-clock').textContent=now.toLocaleTimeString('es-CO');$('#top-date').textContent=now.toLocaleDateString('es-CO');};
    clock();setInterval(clock,1000);
    await run('Verificando tu sesión y consultando envíos…',async () => {
      const session = await FraguaAPI.request('session');
      $('#current-user').textContent = session.user.usuario;
      await reloadGuides();
    });
    setInterval(autoRefresh,30000);
  });
}());
