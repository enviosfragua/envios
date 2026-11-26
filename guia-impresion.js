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
    const url = new URL('consulta_externa.html', document.baseURI);
    url.searchParams.set('numero',numero);
    const online = /^https?:$/.test(url.protocol) && !/^(localhost|127\.0\.0\.1)$/i.test(url.hostname);
    const text = online ? url.href : 'FRAGUA | GUIA: ' + numero + ' | ESTADO: ' + String(guide.estado || 'Sin estado');
    const node = document.createElement('div');
    new QRCode(node,{text,width:256,height:256,correctLevel:QRCode.CorrectLevel.M});
    const source = node.querySelector('canvas');
    if (!source) throw new Error('No se pudo generar el QR de la guía.');
    const canvas = document.createElement('canvas');
    canvas.width=canvas.height=320;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,320,320);ctx.drawImage(source,24,24,272,272);
    const image = '<img class="guide-qr-image" src="' + canvas.toDataURL('image/png') + '" alt="QR de la guía ' + escape(numero) + '">';
    return (online ? '<a href="' + escape(url.href) + '" target="_blank" rel="noopener">' + image + '</a>' : image) + '<strong>' + (online ? 'Consultar envío' : 'Identificación del envío') + '</strong>';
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
    @page { size:A4; margin:10mm; }
    * { box-sizing:border-box; }
    body { margin:0; color:#111; background:white; font:11px Arial,sans-serif; -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .page { width:190mm; break-after:page; }
    .page:last-child { break-after:auto; }
    .slip { min-height:133mm; border:1.2px solid #202a32; border-radius:1mm; padding:2.5mm; overflow-wrap:anywhere; display:flex; flex-direction:column; background:#fff; }
    header { display:flex; justify-content:space-between; align-items:center; gap:3mm; min-height:17mm; margin-bottom:1.5mm; padding:1mm 2mm; border:1px solid #26343e; border-bottom:2px solid #f58220; }
    header::before, header::after { display:none; }
    .brand-area { align-self:stretch; display:flex; align-items:center; width:44%; background:#fff; padding:0; }
    .brand { font-size:27px; font-weight:900; font-style:italic; letter-spacing:-1px; line-height:1; }
    .brand-mark { color:#e96c00; letter-spacing:-5px; margin-right:3mm; }
    .print-brand-logo { width:100%; max-width:165px; height:13mm; display:block; object-fit:contain; }
    .print-partner-logo { width:23px; height:23px; object-fit:contain; border-radius:2px; background:#fff; }
    .subtitle, .label { font-size:8px; color:#333; text-transform:uppercase; }
    .subtitle { margin-top:1mm; letter-spacing:2px; font-weight:bold; }
    .guide { text-align:right; width:48%; padding:1mm; align-self:stretch; display:flex; flex-direction:column; justify-content:center; }
    .guide strong { display:block; font-size:20px; margin-top:1mm; letter-spacing:1px; }
    .guide-barcode { display:block; width:100%; height:8mm; margin:1mm auto 0; fill:#111; }
    .service { display:flex; justify-content:space-between; align-items:center; gap:2mm; background:#202a32; color:white; padding:1.5mm 2mm; font-size:9px; font-weight:bold; letter-spacing:.35px; }
    .service-name,.meta span { display:flex; align-items:center; gap:2mm; }.service-name { flex:1; }.service .icon { color:#f58220; width:4.5mm; height:4.5mm; }
    .meta { display:flex; justify-content:space-between; gap:4mm; padding:1mm 2mm; font-size:9px; font-weight:bold; }.meta .icon { width:3.5mm; height:3.5mm; }.meta span:last-child { border-left:1px solid #b2bac0; padding-left:2mm; }
    .grid { display:grid; grid-template-columns:1fr 1fr; gap:1mm .5mm; padding:0 1mm; }
    .field { min-width:0; padding:1mm; border:1px solid #aeb8bf; border-radius:.5mm; display:flex; align-items:center; gap:2mm; background:#fff; }
    .field-icon { flex:0 0 7mm; border-right:1px solid #b5bec6; padding-right:2mm; }.field-icon .icon { width:4.5mm; height:4.5mm; }.field-copy { min-width:0; }.icon { width:4mm; height:4mm; display:inline-block; flex-shrink:0; color:#253139; }.destination .field-icon { color:#ffb300; }.destination .icon { color:#ffb300; }
    .wide { grid-column:1 / -1; }
    .label { display:block; margin-bottom:.4mm; font-weight:bold; letter-spacing:.3px; color:#374653; font-size:7px; }
    .value { white-space:pre-wrap; font-weight:600; }
    .destination { border:1.5px solid #f58220; background:#fffaf5; }.destination .value { font-size:13px; font-weight:800; text-transform:uppercase; }
    table { width:calc(100% - 2mm); border-collapse:separate; border-spacing:0; border:1px solid #a9b5bf; border-radius:1.5mm; overflow:hidden; margin:1.5mm 1mm 0; table-layout:fixed; font-size:10px; }
    th, td { border-right:1px solid #c0c9d1; padding:.9mm; text-align:left; vertical-align:top; }
    th { background:#26343e; color:#fff; font-size:8px; text-transform:uppercase; }td { border-top:1px solid #c0c9d1; background:#fff; }th:last-child,td:last-child { border-right:0; }th:first-child,td:first-child,th:nth-child(3),td:nth-child(3),th:nth-child(4),td:nth-child(4) { text-align:center; }
    th:first-child { width:6%; } th:nth-child(2) { width:46%; }
    th:nth-child(3), th:nth-child(4) { width:12%; } th:last-child { width:24%; }
    td:last-child, th:last-child { text-align:right; }
    tr { break-inside:avoid; }
    .total { display:flex; justify-content:space-between; gap:2mm; padding:1.5mm 0; margin:1.5mm 1mm 2mm; border-left:3px solid #f58220; font-weight:bold; background:#f2f4f5; font-size:9px; }.total>span { display:flex; align-items:center; gap:2mm; padding:0 3mm; }.total>span+span { border-left:1px solid #aeb8bf; }
    .receipt { border:1px solid #65737e; border-radius:.5mm; margin-top:auto; padding:2mm; display:flex; align-items:stretch; gap:3mm; min-height:28mm; }
    .receipt-signing { flex:1; min-width:0; display:flex; flex-direction:column; }
    .qr-validation { width:27mm; flex:0 0 27mm; border-left:1px solid #ffb900; padding-left:3mm; text-align:center; align-self:center; }
    .guide-qr-image { width:21mm; height:21mm; display:block; margin:auto; image-rendering:pixelated; }
    .qr-validation a { display:block; }
    .qr-validation strong { display:block; font-size:7px; margin-top:1mm; text-transform:uppercase; }
    .receipt-title { font-size:8px; font-weight:bold; text-transform:uppercase; display:flex; align-items:center; gap:2mm; color:#263744; }.receipt-title .icon { color:#ffb900; }
    .signatures { display:flex; gap:5mm; padding:6mm 2mm 0; }
    .signature { flex:1; border-top:1px solid #333; padding-top:1mm; text-align:center; font-size:7px; }
    footer { font-size:6.5px; margin-top:auto; padding-top:3mm; color:#46535e; display:flex; align-items:center; gap:1mm; }footer .icon { width:2.5mm; height:2.5mm; }
    .cut { height:7mm; display:flex; align-items:center; }
    .cut::after { content:''; width:100%; border-top:1px dashed #999; }
    .measure { position:absolute; left:-10000px; top:0; width:190mm; }
    @page { size:A4; margin:6mm; }
    .page { width:198mm; height:285mm; display:grid; grid-template-columns:minmax(0,1fr); grid-template-rows:repeat(3,minmax(0,1fr)); gap:2mm; break-after:page; }
    .page:last-child { break-after:auto; }
    .slip { min-height:0; height:100%; padding:2mm; border:1px solid #35434c; border-radius:1mm; box-shadow:none; overflow:hidden; }
    header { min-height:18mm; height:18mm; flex:0 0 18mm; margin:0 0 1mm; padding:1mm 2mm; border:0; border-bottom:1.5px solid #f58220; }
    .brand-area { width:42%; }
    .print-brand-logo { height:12mm; }
    .guide { width:56%; padding:0; text-align:right; }
    .guide strong { font-size:15px; margin:.2mm 0 0; letter-spacing:.5px; }
    .guide .label { font-size:6.5px; }
    .guide-barcode { height:7mm; margin:.5mm 0 0 auto; max-width:100%; }
    .service { min-height:6mm; padding:.7mm 1.5mm; font-size:7px; }
    .service-name { gap:1mm; }.service .icon { width:3.5mm; height:3.5mm; }
    .service .sheet-count { display:none; }
    .print-partner-logo { width:16px; height:16px; }
    .meta { padding:1mm 1.5mm; gap:2mm; font-size:6.5px; }
    .meta .icon { width:3mm; height:3mm; }
    .grid { gap:1mm; padding:0; }
    .field { padding:1mm; gap:1.5mm; border-radius:.5mm; }
    .field-icon { flex-basis:5mm; padding-right:1mm; }.field-icon .icon { width:3.5mm; height:3.5mm; }
    .label { font-size:6px; margin-bottom:.3mm; letter-spacing:.1px; }
    .value { font-size:8px; line-height:1.15; }
    .destination .value { font-size:10px; }
    .item-summary { border:1px solid #aeb8bf; margin-top:1mm; padding:1mm; min-height:10mm; font-size:7px; line-height:1.2; }
    .item-summary .label { display:block; }
    .item-summary .value { display:-webkit-box; -webkit-box-orient:vertical; -webkit-line-clamp:2; overflow:hidden; }
    .total { margin:1mm 0 0; padding:1.2mm 0; font-size:7px; gap:1mm; }
    .total>span { gap:1mm; padding:0 1.5mm; white-space:nowrap; }.total .icon { width:3mm; height:3mm; }
    .receipt, .cut { display:none; }
    @page { size:A4; margin:5mm; }
    body { font:8px Arial,sans-serif; color:#111; }
    .page { width:200mm; height:287mm; display:grid; grid-template-columns:1fr; grid-template-rows:repeat(3,minmax(0,1fr)); gap:2mm; break-after:page; }
    .page:last-child { break-after:auto; }
    .label-pair { min-height:0; display:grid; grid-template-columns:1fr 1fr; gap:2mm; break-inside:avoid; }
    .panel { min-width:0; height:100%; border:1px solid #111; padding:2mm; overflow:hidden; background:#fff; }
    .sender-label { display:flex; flex-direction:column; }
    .brandline { display:flex; align-items:center; justify-content:space-between; gap:2mm; min-height:12mm; padding-bottom:1mm; border-bottom:1px solid #111; }
    .print-brand-logo { width:47mm; max-width:65%; height:10mm; object-fit:contain; object-position:left center; }
    .sender-brand-note { text-align:right; font-size:6px; font-weight:bold; }
    .left-service { display:flex; align-items:center; gap:2mm; padding:1.5mm 0; font-size:7px; font-weight:bold; }
    .print-partner-logo { width:11mm; height:11mm; object-fit:contain; }
    .left-fields { border:1px solid #111; padding:1.5mm; display:grid; grid-template-columns:1fr 1fr; gap:1.5mm 2mm; }
    .print-field { min-width:0; padding:0 0 1mm; border-bottom:1px solid #777; }
    .print-field.wide { grid-column:1/-1; }
    .print-field b,.print-content b { display:block; font-size:6px; margin-bottom:.5mm; }
    .print-field span { display:block; font-size:8px; font-weight:bold; overflow-wrap:anywhere; min-height:3mm; }
    .print-content { border:1px solid #111; border-top:0; padding:1.5mm; min-height:13mm; line-height:1.25; overflow-wrap:anywhere; }
    .left-barcode { width:65mm; max-width:85%; height:9mm; margin:auto 0 0 auto; fill:#111; }
    .barcode-number { text-align:right; font-size:7px; letter-spacing:1px; padding-right:8mm; }
    .shipment-label { display:flex; padding:0; }
    .shipment-main { min-width:0; flex:1; padding:1.5mm; display:flex; flex-direction:column; }
    .tracking-barcode { width:58mm; max-width:75%; height:8mm; margin:0 0 1mm auto; fill:#111; }
    .shipment-title { background:#111; color:#fff; font-weight:bold; font-size:11px; padding:1mm 1.5mm; }
    .shipment-no { display:flex; gap:2mm; border:1px solid #111; border-top:0; padding:1mm; font-size:8px; }
    .shipment-no strong { font-size:10px; }
    .section-title { font-size:8px; font-weight:bold; border:1px solid #111; border-top:0; padding:.8mm 1mm; background:#f1f1f1; }
    .shipment-fields { display:grid; grid-template-columns:1fr 1fr; border:1px solid #111; border-top:0; padding:1mm; gap:1mm 2mm; }
    .shipment-fields .print-field { border-bottom:1px solid #aaa; }
    .shipment-fields .print-field span { min-height:3.5mm; }
    .shipment-obs { margin-top:auto; border:1px solid #111; padding:1mm; min-height:9mm; overflow-wrap:anywhere; }
    .shipment-obs b { display:block; font-size:7px; }
    .side-tag { flex:0 0 10mm; border-left:1px solid #111; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:2mm; font-weight:bold; }
    .side-tag span { writing-mode:vertical-rl; transform:rotate(180deg); font-size:8px; }
    .side-tag small { writing-mode:vertical-rl; transform:rotate(180deg); font-size:7px; }
    .brandline { min-height:9mm; }.print-brand-logo { height:7.5mm; }
    .left-service { min-height:8mm; padding:1mm 0; font-size:6.5px; }
    .left-fields { padding:1mm; gap:1mm 1.5mm; }
    .print-field { padding-bottom:.6mm; }.print-field b,.print-content b { font-size:5.5px; }
    .print-field span { font-size:7px; min-height:2.5mm; }
    .print-content { min-height:9mm; padding:1mm; font-size:6.5px; }
    .sender-label .guide-barcode { width:65mm; max-width:85%; height:7mm; margin:auto 0 0 auto; }
    .shipment-label .guide-barcode { width:58mm; max-width:75%; height:7mm; margin:0 0 1mm auto; }
    .barcode-number { font-size:6px; padding-right:8mm; }
    .shipment-title { font-size:9px; padding:.8mm 1mm; }
    .shipment-no { padding:.7mm; font-size:7px; }.shipment-no strong { font-size:8px; }
    .section-title { font-size:7px; padding:.6mm .8mm; }
    .shipment-fields { padding:.8mm; gap:.8mm 1.5mm; }
    .shipment-fields .print-field span { font-size:6.5px; min-height:2.5mm; }
    .shipment-obs { min-height:7mm; padding:.8mm; font-size:6.5px; }
    .item-head,.item-line { display:grid; grid-template-columns:minmax(0,1fr) 9mm 9mm 18mm; gap:1mm; align-items:center; }
    .item-head { font-size:5px; font-weight:bold; border-bottom:1px solid #111; padding:.5mm 0; }
    .item-line { font-size:6px; border-bottom:1px solid #ddd; padding:.5mm 0; }
    .item-line span:first-child { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
    .print-content-totals { font-size:5.5px; font-weight:bold; padding-top:.7mm; }
    .left-obs { border:1px solid #111; border-top:0; padding:1mm; min-height:7mm; font-size:6px; overflow-wrap:anywhere; }
    .left-obs b { display:block; font-size:5.5px; margin-bottom:.5mm; }
    .tracking-codes { display:flex; align-items:flex-end; justify-content:flex-end; gap:2mm; margin-bottom:1mm; min-height:16mm; }
    .shipment-label .tracking-codes .guide-barcode { width:65mm; max-width:calc(100% - 19mm); height:8mm; margin:0; flex:1 1 auto; }
    .tracking-qr { width:16mm; flex:0 0 16mm; text-align:center; }
    .tracking-qr .guide-qr-image { display:block; width:13mm; height:13mm; margin:0 auto; }
    .tracking-qr a { display:block; }
    .tracking-qr strong { display:block; font-size:4.5px; margin-top:.4mm; text-transform:uppercase; }
    .slip,.receipt,.cut,.meta,.total,.item-summary { display:none; }
    .panel { border-color:#21364d; }
    .brandline { border-color:#21364d; min-height:11mm; }
    .print-brand-logo { width:49mm; height:9mm; }
    .sender-brand-note { font-size:7px; line-height:1.15; }
    .left-service { min-height:13mm; font-size:8px; line-height:1.2; }
    .print-partner-logo { width:14mm; height:14mm; }
    .left-fields { gap:1.2mm 1.5mm; }
    .print-field b,.print-content b { font-size:7px; }
    .print-field span { font-size:9px; min-height:3mm; }
    .print-content { padding:1.2mm; }
    .item-head { font-size:6px; padding:.7mm 0; }
    .item-line { font-size:7px; padding:.7mm 0; }
    .print-content-totals { font-size:6.5px; padding-top:1mm; }
    .left-obs { font-size:7px; min-height:8mm; }
    .left-obs b { font-size:6.5px; }
    .sender-label .guide-barcode { height:9mm; }
    .barcode-number { font-size:7px; }
    .tracking-codes { align-items:flex-start; min-height:17mm; }
    .shipment-label .tracking-codes .guide-barcode { height:9mm; margin-top:4mm; }
    .tracking-qr { width:17mm; flex-basis:17mm; }
    .tracking-qr .guide-qr-image { width:14mm; height:14mm; }
    .tracking-qr strong { font-size:0; }
    .tracking-qr strong::after { content:'CONOZCA SU ENVÍO'; display:block; font-size:5px; }
    .shipment-title { background:#12233e; font-size:11px; padding:1mm 1.5mm; }
    .shipment-no { font-size:8.5px; padding:1mm; }
    .shipment-no strong { font-size:9.5px; }
    .section-title { font-size:8px; padding:.8mm 1mm; }
    .shipment-fields { padding:1mm; gap:1mm 1.5mm; }
    .shipment-fields .print-field b { font-size:7px; }
    .shipment-fields .print-field span { font-size:8.5px; min-height:3mm; }
    .shipment-obs { font-size:8px; min-height:9mm; padding:1mm; }
    .shipment-obs b { font-size:8px; }
    .side-tag span { font-size:9px; }
    .side-tag small { font-size:8px; }
    .tracking-codes { min-height:22mm; }
    .shipment-label .tracking-codes .guide-barcode { max-width:calc(100% - 25mm); }
    .tracking-qr { width:22mm; flex-basis:22mm; }
    .tracking-qr .guide-qr-image { width:20mm; height:20mm; }
    .tracking-qr strong::after { font-size:5.5px; }
  `;

  function icon(name) {
    const shapes = {
      user:'<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3Z"/>',
      pin:'<path d="M12 23S3 14 3 9a9 9 0 0 1 18 0c0 5-9 14-9 14Z"/><circle cx="12" cy="9" r="3" fill="white"/>',
      note:'<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 7h8M8 11h8M8 15h8M8 18h5" fill="none" stroke="white" stroke-width="1.5"/>',
      truck:'<path d="M2 5h13v12H2ZM15 10h4l4 5v3h-8" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="6" cy="19" r="2"/><circle cx="19" cy="19" r="2"/>',
      calendar:'<rect x="3" y="5" width="18" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M8 2v6M16 2v6M7 14h3m4 0h3m-10 4h3m4 0h3" stroke="currentColor" stroke-width="2"/>',
      clock:'<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 6v6l4 3" fill="none" stroke="currentColor" stroke-width="2"/>',
      box:'<path d="m12 2 10 5v11l-10 5-10-5V7Z"/><path d="m2 7 10 5 10-5M12 12v11M7 4l10 5" fill="none" stroke="white" stroke-width="1.2"/>',
      weight:'<path d="M9 6h6l5 16H4Z"/><circle cx="12" cy="4" r="3" fill="none" stroke="currentColor" stroke-width="2"/><text x="8" y="18" fill="white" font-size="8" font-family="Arial">G</text>',
      money:'<ellipse cx="12" cy="5" rx="9" ry="4"/><path d="M3 9c4 4 14 4 18 0v4c-4 4-14 4-18 0Zm0 7c4 4 14 4 18 0v4c-4 4-14 4-18 0Z"/>',
      pen:'<path d="m3 16 13-13 5 5L8 21l-6 1Z"/><path d="m13 6 5 5M3 16l5 5" fill="none" stroke="white"/>',
      info:'<circle cx="12" cy="12" r="11"/><path d="M12 10v8" stroke="white" stroke-width="2"/><circle cx="12" cy="6" r="1.2" fill="white"/>'
    };
    return '<svg class="icon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' + shapes[name] + '</svg>';
  }

  function pairArticle(guide) {
    const items = Array.isArray(guide.pedidos) ? guide.pedidos : [];
    const total = items.reduce((sum, item) => sum + number(item.valor), 0);
    const totalKnown = items.length > 0 && items.every(item => item.valor != null && item.valor !== '' && Number.isFinite(Number(item.valor)));
    const units = items.reduce((sum, item) => sum + number(item.cantidad ?? 1), 0);
    const itemRows = items.slice(0, 4).map(item => {
      const description = escape(item.descripcion || 'Articulo');
      const quantity = escape(item.cantidad ?? 1);
      const itemWeight = escape(item.peso ?? '—');
      const value = item.valor == null || item.valor === '' ? '—' : escape(money(item.valor));
      return '<div class="item-line"><span>' + description + '</span><span>' + quantity + '</span><span>' + itemWeight + '</span><span>' + value + '</span></div>';
    }).join('') + (items.length > 4 ? '<div class="item-line"><span>+' + (items.length - 4) + ' artículos más</span><span></span><span></span><span></span></div>' : '');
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
    return `<div class="label-pair">
      <section class="panel sender-label">
        <div class="brandline"><img class="print-brand-logo" src="fragua-logo.svg" alt="Fragua"><div class="sender-brand-note">ENVÍOS Y TRANSPORTE<br>NIT. 890.319.619-2</div></div>
        <div class="left-service"><img class="print-partner-logo" src="OIP.jpeg" alt="Zima"><span>Compañía de envío<br>Rastreo: ${sender}</span></div>
        <div class="left-fields">
          <div class="print-field"><b>REMITENTE</b><span>${sender}</span></div><div class="print-field"><b>GUÍA</b><span>${numberText}</span></div>
          <div class="print-field wide"><b>DESTINATARIO</b><span>${recipient}</span></div>
          <div class="print-field wide"><b>DIRECCIÓN DE ENTREGA</b><span>${address}</span></div>
        </div>
        <div class="print-content"><b>CONTENIDO DEL ENVÍO</b><div class="item-head"><span>DESCRIPCIÓN</span><span>CANT.</span><span>KG</span><span>VALOR</span></div>${itemRows}<div class="print-content-totals">UNIDADES: ${units} · PESO: ${weight} · DECLARADO: ${escape(declared)}</div></div>
        <div class="left-obs"><b>OBSERVACIONES</b>${observations}</div>
        ${barcode}<div class="barcode-number">${numberText}</div>
      </section>
      <section class="panel shipment-label">
        <div class="shipment-main">
          <div class="tracking-codes">${barcode}<div class="tracking-qr">${qr}</div></div>
          <div class="shipment-title">Información del envío</div>
          <div class="shipment-no"><strong>No. de guía:</strong><span>${numberText}</span></div>
          <div class="shipment-no"><strong>Fecha de envío:</strong><span>${created}</span></div>
          <div class="shipment-no"><strong>Estado:</strong><span>${escape(guide.estado || '—')}</span></div>
          <div class="section-title">Remitente</div>
          <div class="shipment-fields"><div class="print-field wide"><b>Nombre</b><span>${sender}</span></div></div>
          <div class="section-title">Destinatario</div>
          <div class="shipment-fields"><div class="print-field"><b>Nombre</b><span>${recipient}</span></div><div class="print-field"><b>Ciudad / dirección</b><span>${address}</span></div></div>
          <div class="shipment-obs"><b>Observaciones:</b>${observations}</div>
        </div>
        <aside class="side-tag"><span>ETIQUETA No. 1 de 1</span><small>O.P.: ${numberText}</small></aside>
      </section>
    </div>`;
  }

  function render(doc, guide) {
    doc.open();
    doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><base href="${escape(document.baseURI)}"><title>Guia ${escape(guide.numero || 'envio')}</title><style>${styles}</style></head><body></body></html>`);
    doc.close();
    doc.body.innerHTML = `<section class="page">${Array.from({ length: 3 }, () => pairArticle(guide)).join('')}</section>`;
    return;


  }

  function renderPreview(doc, guide) {
    doc.open();
    doc.write(`<!doctype html><html lang="es"><head><meta charset="utf-8"><base href="${escape(document.baseURI)}"><style>${styles}
      html,body{margin:0!important;min-height:0!important;background:#f1f4f8!important}
      body.preview-mode{padding:8px;overflow:hidden}
      .preview-mode .page{display:block;width:100%;height:auto;grid-template-columns:1fr;grid-template-rows:none;gap:0;break-after:auto}
      .preview-mode .label-pair{width:100%;height:auto;grid-template-columns:minmax(0,1fr) minmax(0,1.08fr);gap:6px}
      .preview-mode .panel{height:auto;min-height:330px;padding:7px;border-radius:5px}
      .preview-mode .print-brand-logo{max-width:62%}
      .preview-mode .side-tag{flex-basis:8mm}
      .preview-mode .shipment-label .tracking-codes .guide-barcode{max-width:calc(100% - 23mm)}
    </style></head><body class="preview-mode"></body></html>`);
    doc.close();
    doc.body.innerHTML = `<section class="page">${pairArticle(guide)}</section>`;
  }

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
