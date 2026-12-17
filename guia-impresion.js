/* Plantilla de impresión y PDF. Generación QR local con vendor/qrcode.min.js. */
(function () {
  'use strict';
  const escape = (value) => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const number = value => Number.isFinite(Number(value)) ? Number(value) : 0;
  const money = value => '$ ' + number(value).toLocaleString('es-CO');
  const date = value => {
    if (!value) return '—';
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? String(value) : parsed.toLocaleString('es-CO', { timeZone: 'America/Bogota' });
  };
  function qrMarkup(guide) {
    if (!window.QRCode) throw new Error('Falta cargar vendor/qrcode.min.js para generar el QR.');
    const numero = String(guide.numero || '').trim();
    const url = new URL('https://script.google.com/macros/s/AKfycbzl9ZzgKT8f7cTerG7SeKy_eW7XJhhyHfmASEkhD5sGaOSHvx_wIgaphRnRLgy79P3phw/exec');
    url.searchParams.set('action','guide');
    url.searchParams.set('numero',numero);
    const node = document.createElement('div');
    new QRCode(node,{text:url.href,width:256,height:256,correctLevel:QRCode.CorrectLevel.M});
    const source = node.querySelector('canvas');
    if (!source) throw new Error('No se pudo generar el QR de la guía.');
    const canvas = document.createElement('canvas');
    canvas.width=canvas.height=320;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,320,320);ctx.drawImage(source,24,24,272,272);
    const image = '<img class="guide-qr-image" src="' + canvas.toDataURL('image/png') + '" alt="QR de la guía ' + escape(numero) + '">';
    return '<a href="' + escape(url.href) + '" target="_blank" rel="noopener">' + image + '</a><strong>Ver ficha y firmar</strong>';
  }
  function barcodeMarkup(value) {
    const patterns = {
      '0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nwnwnnnnw','3':'wwnwnnnnn','4':'nnwwnnnnw','5':'wnwwnnnnn','6':'nwwwnnnnn','7':'nnnwwnnnw','8':'wnnwwnnnn','9':'nwnwwnnnn',
      'A':'wnnnnwnnw','B':'nwnnnwnnw','C':'wwnnnwnnn','D':'nnwnnwnnw','E':'wnwnnwnnn','F':'nwwnnwnnn','G':'nnnnwwnnw','H':'wnnnwwnnn','I':'nwnnwwnnn','J':'nnwnwwnnn',
      'K':'wnnnnnwwn','L':'nwnnnnwwn','M':'wwnnnnwnn','N':'nnwnnnwwn','O':'wnwnnnwnn','P':'nwwnnnwnn','Q':'nnnnwnwwn','R':'wnnnwnwnn','S':'nwnnwnwnn','T':'nnwnwnwnn',
      'U':'wnnnnnnww','V':'nwnnnnnww','W':'wwnnnnnwn','X':'nnwnnnnww','Y':'wnwnnnnwn','Z':'nwwnnnnwn','-':'nnnwnnwnw','*':'nwnnwnwnn'
    };
    const code = String(value || '').toUpperCase();
    if (!code || [...code].some(char => !patterns[char])) return '';
    let x = 10;
    let bars = '';
    for (const char of '*' + code + '*') {
      const pattern = patterns[char];
      for (let i = 0; i < pattern.length; i++) {
        const width = pattern[i] === 'w' ? 3 : 1;
        if (i % 2 === 0) bars += `<rect x="${x}" y="0" width="${width}" height="42"/>`;
        x += width;
      }
      x += 1;
    }
    return `<svg class="guide-barcode" viewBox="0 0 ${x + 9} 42" role="img" aria-label="Código de barras ${escape(code)}" shape-rendering="crispEdges">${bars}</svg>`;
  }

  const styles = `
    @page { size:A4; margin:5mm }
    * { box-sizing:border-box }
    body { margin:0; color:#12233e; font:10px/1.25 Arial,sans-serif; print-color-adjust:exact; -webkit-print-color-adjust:exact }
    .page { width:200mm; height:286mm; display:grid; grid-template-rows:repeat(3,minmax(0,1fr)); gap:2mm }
    .label-pair { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:2mm; min-height:0; break-inside:avoid }
    .panel { min-height:0; display:flex; flex-direction:column; padding:2.5mm 3mm; border:1px solid #78899c; border-top:3px solid #12233e; background:white; overflow-wrap:anywhere }
    .shipment-label { border-top-color:#ed7816 }
    header,.tracking,.meta,.totals { display:flex; align-items:center; justify-content:space-between; gap:2mm }
    header { padding-bottom:1.5mm; border-bottom:1px solid #bac6d3 }
    .brand { display:flex; align-items:center; gap:1mm }
    .brand img { width:33mm; height:9mm }
    .brand img+img { width:9mm; object-fit:contain }
    header div:last-child { text-align:right }
    b,.item-head,.tracking-qr strong { display:block; font-size:8px; font-weight:700; letter-spacing:.65px; text-transform:uppercase; color:#485d74 }
    header b { color:#12233e; font-size:9px }
    small { font-size:8px }
    .details { margin:1.8mm 0; display:grid; gap:1.5mm; grid-template-columns:repeat(2,minmax(0,1fr)) }
    .wide { grid-column:1/-1 }
    .details strong,.meta strong { display:block; margin-top:.4mm; font-size:11px }
    .item-head,.item-line { display:grid; grid-template-columns:minmax(0,1fr) 10mm 10mm 20mm; gap:1mm; padding:.65mm 1mm; font-size:9px; text-align:right }
    .item-head { background:#eaf0f6; border-block:1px solid #bac6d3; font-size:8px }
    .item-line { border-bottom:1px solid #dce3ea }
    .item-line span:first-child,.item-head span:first-child { text-align:left }
    .totals { padding:1.2mm 1mm; font-weight:bold; font-variant-numeric:tabular-nums }
    .totals span:last-child,.meta div:last-child { text-align:right }
    .notes { border-top:1px dashed #99a9ba; padding:1.5mm 0; white-space:pre-line }
    .notes b { margin-bottom:.5mm }
    .barcode { text-align:center; margin-top:auto; padding-top:1mm }
    .guide-barcode { display:block; width:100%; height:9mm; fill:black }
    .barcode strong { display:block; letter-spacing:1.5px; margin-top:.5mm }
    .tracking { margin-bottom:1.5mm }
    .tracking > div:first-child { flex:1; min-width:0 }
    .tracking b { border-left:3px solid #ed7816; padding-left:1.5mm; font-size:9px }
    .number { display:block; font-size:18px; letter-spacing:.4px; margin:.7mm 0 1mm }
    .tracking-qr { text-align:center; flex:0 0 25mm }
    .guide-qr-image { width:22mm; height:22mm; display:block; margin:auto; image-rendering:pixelated }
    .tracking-qr strong { font-size:7px; letter-spacing:.2px }
    .meta { padding:1.5mm 2mm; background:#edf2f7; border-block:1px solid #bac6d3 }
    .destination { border-left:3px solid #ed7816; padding:2mm 2.5mm; margin:2mm 0; background:#fff6ec }
    .destination strong { display:block; font-size:15px; margin:.5mm 0 1.5mm }
    .destination address { font-style:normal; font-size:13px; font-weight:bold; margin-top:.5mm }
    .origin { margin-bottom:2mm; font-size:11px; font-weight:bold }
    footer { margin-top:auto; border-top:1px solid #bac6d3; padding-top:1.5mm; display:flex; justify-content:space-between; font-size:9px; font-weight:bold }
    .preview { padding:10px; background:#eef2f7 }
    .preview .label-pair { max-width:850px; margin:auto; gap:10px }
    .preview .panel { min-height:94mm; border-radius:6px; box-shadow:0 2px 5px #12233e12 }
    @media screen and (max-width:710px) {
      .preview .label-pair { grid-template-columns:100% }
    }
    @media screen and (max-width:340px) {
      .preview .brand img { width:23mm }
      .preview .brand img+img { width:7mm }
      .preview .number { font-size:14px }
      .preview .panel { padding:8px }
    }
  `;

  function pairArticle(guide) {
    const items = Array.isArray(guide.pedidos) ? guide.pedidos : [];
    const total = items.reduce((sum, item) => sum + number(item.valor), 0);
    const totalKnown = items.length > 0 && items.every(item => item.valor != null && item.valor !== '' && Number.isFinite(Number(item.valor)));
    const units = items.reduce((sum, item) => sum + number(item.cantidad ?? 1), 0);
    const itemRows = items.slice(0, 4).map(item => {
      const description = escape(item.descripcion || 'Artículo');
      const quantity = escape(item.cantidad ?? 1);
      const itemWeight = escape(item.peso ?? '—');
      const value = item.valor == null || item.valor === '' ? '—' : escape(money(item.valor));
      return '<div class="item-line"><span>' + description + '</span><span>' + quantity + '</span><span>' + itemWeight + '</span><span>' + value + '</span></div>';
    }).join('') + (items.length > 4 ? '<div class="item-line"><span>+' + (items.length - 4) + (items.length === 5 ? ' artículo' : ' artículos') + ' más</span><span></span><span></span><span></span></div>' : '');
    const barcode = barcodeMarkup(guide.numero);
    const qr = qrMarkup(guide);
    const numberText = escape(guide.numero || '—');
    const sender = escape(guide.remitente || '—');
    const recipient = escape(guide.destinatario || '—');
    const address = escape(guide.direccion || '—');
    const observations = escape(guide.obs || '—');
    const created = escape(date(guide.created_at));
    const declared = totalKnown ? money(total) : 'No informado';
    const weight = guide.peso !== '' && guide.peso != null ? escape(guide.peso) + ' kg' : '—';
    const notes = `<div class="notes"><b>Observaciones</b>${observations}</div>`;
    return `<div class="label-pair">
      <section class="panel">
        <header>
          <div class="brand"><img src="fragua-logo.svg" alt="Fragua"><img src="OIP.jpeg" alt="Zima"></div>
          <div><b>Comprobante de envío</b><small>NIT 890.319.619-2</small></div>
        </header>
        <div class="content">
          <div class="details">
            <div><b>Remitente</b><strong>${sender}</strong></div>
            <div><b>Destinatario</b><strong>${recipient}</strong></div>
            <div class="wide"><b>Dirección de entrega</b><strong>${address}</strong></div>
          </div>
          <div class="item-head"><span>Descripción</span><span>Cant.</span><span>kg</span><span>Valor</span></div>
          ${itemRows}
          <div class="totals">
            <span><b>Unidades</b>${units}</span><span><b>Peso</b>${weight}</span>
            <span><b>Valor declarado</b>${escape(declared)}</span>
          </div>
          ${notes}
        </div>
        <div class="barcode">${barcode}<strong>${numberText}</strong></div>
      </section>
      <section class="panel shipment-label">
        <div class="tracking">
          <div><b>Guía de envío</b><strong class="number">${numberText}</strong>${barcode}</div>
          <div class="tracking-qr">${qr}</div>
        </div>
        <div class="content">
          <div class="meta">
            <div><b>Fecha de envío</b><strong>${created}</strong></div>
            <div><b>Estado</b><strong>${escape(guide.estado || '—')}</strong></div>
          </div>
          <div class="destination">
            <b>Destinatario</b><strong>${recipient}</strong>
            <b>Dirección de entrega</b><address>${address}</address>
          </div>
          <div class="origin"><b>Remitente</b>${sender}</div>
          ${notes}
        </div>
        <footer><span>Etiqueta 1 de 1</span><span>O.P. ${numberText}</span></footer>
      </section>
    </div>`;
  }

  function renderDocument(doc, guide, preview) {
    const pair = pairArticle(guide);
    doc.open();
    doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><base href="${escape(document.baseURI)}"><title>Guía ${escape(guide.numero || 'envío')}</title><style>${styles}</style></head><body></body></html>`);
    doc.close();
    if (preview) {
      doc.body.className = 'preview';
      doc.body.innerHTML = pair;
      return;
    }
    doc.body.innerHTML = `<section class="page">${pair.repeat(3)}</section>`;
    // Ajustar solo el texto variable, manteniendo el tamaño de los códigos.
    for (const panel of doc.querySelectorAll('.panel')) {
      const content = panel.querySelector('.content');
      for (let percent = 95; percent >= 25 && panel.scrollHeight > panel.clientHeight; percent -= 5) {
        content.style.zoom = percent + '%';
      }
    }
  }

  const render = (doc, guide) => renderDocument(doc, guide, false);
  const renderPreview = (doc, guide) => renderDocument(doc, guide, true);

  let frame;
  async function print(guide) {
    if (!guide) return;
    if (frame) frame.remove();
    frame = document.createElement('iframe');
    frame.title = 'Guía lista para imprimir o guardar como PDF';
    frame.style.cssText = 'position:fixed;width:1px;height:1px;bottom:0;left:0;border:0;';
    document.body.appendChild(frame);
    render(frame.contentDocument, guide);
    const target = frame.contentWindow;
    await Promise.all([...frame.contentDocument.images].map(img => img.decode().catch(() => {})));
    target.requestAnimationFrame(() => {
      target.focus();
      target.print();
    });
  }
  window.GuiaImpresion = Object.freeze({ print, render, renderPreview, qrMarkup });
}());
