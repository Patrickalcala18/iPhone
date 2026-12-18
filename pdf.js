/* Clean PDF builder for invoices and the résumé.
   Builds the PDF file directly (jsPDF + embedded IBM Plex), so there is no browser print
   dialog and therefore no date, URL, page title or page numbers stamped on the page. */
(function () {
  'use strict';
  const FONTS = { r: '/fonts/pdf/plex-sans-400.ttf', m: '/fonts/pdf/plex-sans-500.ttf', b: '/fonts/pdf/plex-sans-700.ttf', mono: '/fonts/pdf/plex-mono-400.ttf' };
  const LIB = '/vendor/jspdf.umd.min.js';
  let loading = null, fontData = null;

  function loadScript(src) {
    return new Promise((res, rej) => {
      if (window.jspdf) return res();
      const s = document.createElement('script');
      s.src = src; s.async = true;
      s.onload = () => res(); s.onerror = () => rej(new Error('Could not load the PDF tool'));
      document.head.append(s);
    });
  }
  async function b64(url) {
    const r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) throw new Error('Could not load fonts');
    const bytes = new Uint8Array(await r.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }
  function ready() {
    if (!loading) loading = (async () => {
      const [, ...fonts] = await Promise.all([loadScript(LIB), ...Object.values(FONTS).map(b64)]);
      fontData = Object.fromEntries(Object.keys(FONTS).map((k, i) => [k, fonts[i]]));
    })().catch(e => { loading = null; throw e; });
    return loading;
  }
  const isReady = () => !!(fontData && window.jspdf);

  function newDoc(meta) {
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: 'letter', compress: true, putOnlyUsedFonts: true });
    for (const k of Object.keys(FONTS)) {
      doc.addFileToVFS(`plex-${k}.ttf`, fontData[k]);
      doc.addFont(`plex-${k}.ttf`, 'plex-' + k, 'normal', 'Identity-H');
    }
    doc.setProperties({ title: meta.title || '', author: meta.author || '', subject: meta.subject || '', creator: '', keywords: '' });
    doc.setLineJoin('miter');
    return doc;
  }

  const INK = [22, 22, 22], BODY = [51, 51, 51], GREY = [102, 102, 102], FAINT = [140, 140, 140], LINK = [29, 78, 166], OK = [29, 122, 70];
  function pen(doc) {
    return {
      font(k, size, color) { doc.setFont('plex-' + k, 'normal'); doc.setFontSize(size); doc.setTextColor(...(color || INK)); return this; },
      w: t => doc.getTextWidth(String(t)),
      text(t, x, y, o) { doc.text(String(t), x, y, o || {}); return this; },
      link(t, x, y, url, align) {
        const s = String(t), w = doc.getTextWidth(s), x0 = align === 'right' ? x - w : x;
        doc.setTextColor(...LINK);
        doc.text(s, x0, y);
        doc.setDrawColor(...LINK); doc.setLineWidth(0.5); doc.line(x0, y + 1.6, x0 + w, y + 1.6);
        doc.link(x0, y - doc.getFontSize() * 0.85, w, doc.getFontSize() * 1.1, { url });
        return this;
      },
      rule(x1, y, x2, wdt, color) { doc.setDrawColor(...(color || INK)); doc.setLineWidth(wdt); doc.line(x1, y, x2, y); return this; },
      wrap: (t, w) => doc.splitTextToSize(String(t), w),
    };
  }

  /* ---------------- invoice ----------------
     m = { title, stamp, from: { name, sub, lines: [[label, value, url]] }, billTo: { lines: [[label, value, url]] },
           meta: [[label, value]], currency, rows: [[desc, qty, unit, amount]], totals: [[label, value, kind]],
           pay: [[label, value, url]], notes, fileName, docTitle, author } */
  function invoice(m) {
    const doc = newDoc({ title: m.docTitle, author: m.author, subject: 'Invoice' });
    const p = pen(doc);
    const W = 612, H = 792, L = 54, R = W - 54;
    // header
    let y = 74;
    p.font('r', 21).text(m.from.name, L, y);
    p.font('b', 22).text(m.title || 'Invoice', R, y, { align: 'right' });
    let ly = y + 6;
    if (m.from.sub) { ly += 14; p.font('r', 10, BODY).text(m.from.sub, L, ly); }
    for (const [label, value, url] of m.from.lines) {
      for (const [i, part] of String(value).split('\n').entries()) {
        ly += 14;
        p.font('r', 10, BODY);
        if (!label || i) { p.text(part, L, ly); continue; }
        p.text(label + ': ', L, ly);
        const x = L + p.w(label + ': ');
        url ? p.link(part, x, ly, url) : p.text(part, x, ly);
      }
    }
    let ry = y + 6;
    if (m.stamp) {
      const color = m.stamp === 'PAID' ? OK : FAINT;
      p.font('mono', 9, color);
      const sw = p.w(m.stamp) + m.stamp.length * 1.6 + 14;
      doc.setDrawColor(...color); doc.setLineWidth(1.1); doc.rect(R - sw, ry + 8, sw, 19);
      p.text(m.stamp, R - sw / 2, ry + 21, { align: 'center', charSpace: 1.6 });
      ry += 30;
    }
    y = Math.max(ly, ry) + 16;
    p.rule(L, y, R, 1.8);

    // bill to + meta
    y += 30;
    p.font('b', 10).text('Bill To', L, y);
    let by = y;
    const bx = L + 56;
    m.billTo.lines.forEach(([label, value, url], i) => {
      for (const [k, part] of String(value).split('\n').entries()) {
        if (i || k) by += 14;
        p.font('r', 10, BODY);
        if (!label || k) { p.text(part, bx, by); continue; }
        p.text(label + ': ', bx, by);
        const x = bx + p.w(label + ': ');
        url ? p.link(part, x, by, url) : p.text(part, x, by);
      }
    });
    p.font('r', 10);
    const vw = Math.max(...m.meta.map(r => p.w(r[1])));
    const vx = R - Math.max(vw, 70);
    let my = y;
    m.meta.forEach(([label, value], i) => {
      if (i) my += 14;
      p.font('b', 10).text(label, vx - 12, my, { align: 'right' });
      p.font('r', 10, BODY).text(value, vx, my);
    });
    y = Math.max(by, my) + 30;

    // items table
    const cw = [0, 66, 92, 92];
    cw[0] = R - L - cw[1] - cw[2] - cw[3];
    const cx = [L, L + cw[0], L + cw[0] + cw[1], L + cw[0] + cw[1] + cw[2], R];
    const header = () => {
      doc.setFillColor(235, 235, 235); doc.setDrawColor(...INK); doc.setLineWidth(0.75);
      doc.rect(L, y, R - L, 24, 'FD');
      for (let i = 1; i < 4; i++) doc.line(cx[i], y, cx[i], y + 24);
      p.font('b', 10);
      p.text('Description', cx[0] + 8, y + 15.5);
      p.text('Quantity', (cx[1] + cx[2]) / 2, y + 15.5, { align: 'center' });
      p.text('Unit Price', cx[3] - 8, y + 15.5, { align: 'right' });
      p.text('Amount', cx[4] - 8, y + 15.5, { align: 'right' });
      y += 24;
    };
    header();
    for (const [desc, qty, unit, amount] of m.rows) {
      p.font('r', 10, BODY);
      const lines = p.wrap(desc, cw[0] - 16);
      const rh = lines.length * 13 + 14;
      if (y + rh > H - 60) { doc.addPage(); y = 60; header(); p.font('r', 10, BODY); }
      doc.setDrawColor(...INK); doc.setLineWidth(0.75);
      doc.rect(L, y, R - L, rh);
      for (let i = 1; i < 4; i++) doc.line(cx[i], y, cx[i], y + rh);
      p.font('r', 10, BODY);
      lines.forEach((ln, i) => p.text(ln, cx[0] + 8, y + 17 + i * 13));
      p.text(qty, (cx[1] + cx[2]) / 2, y + 17, { align: 'center' });
      p.text(unit, cx[3] - 8, y + 17, { align: 'right' });
      p.text(amount, cx[4] - 8, y + 17, { align: 'right' });
      y += rh;
    }

    // totals
    if (y + 40 + m.totals.length * 22 > H - 60) { doc.addPage(); y = 60; }
    const tx = R - 236;
    y += 4;
    for (const [label, value, kind] of m.totals) {
      if (kind === 'total') {
        y += 22;
        p.font('b', 12).text(label, tx + 8, y);
        p.font('b', 12).text(value, R - 8, y, { align: 'right' });
        p.rule(tx, y + 9, R, 1.2);
        y += 9;
      } else {
        y += 20;
        const c = kind === 'ok' ? OK : BODY;
        p.font(kind === 'ok' ? 'm' : 'r', 10, c).text(label, tx + 8, y);
        p.text(value, R - 8, y, { align: 'right' });
      }
    }

    // payment method
    if (m.pay.length) {
      const need = 36 + m.pay.length * 14;
      if (y + need + 20 > H - 54) { doc.addPage(); y = 40; }
      y += 40;
      p.font('b', 10).text('Payment Method', L, y);
      p.font('r', 10);
      const lw = Math.max(0, ...m.pay.filter(r => r[0]).map(r => p.w(r[0])));
      for (const [label, value, url] of m.pay) {
        y += 15;
        const x = label ? L + lw + 12 : L;
        if (label) p.font('r', 10, GREY).text(label, L, y);
        p.font('r', 10, BODY);
        url ? p.link(value, x, y, url) : p.text(value, x, y);
      }
    }

    // notes
    if (m.notes) {
      p.font('r', 9, GREY);
      const lines = p.wrap(m.notes, R - L);
      if (y + 40 + lines.length * 12 > H - 40) { doc.addPage(); y = 40; }
      y += 30;
      p.rule(L, y, R, 0.5, [226, 226, 226]);
      lines.forEach((ln, i) => p.text(ln, L, y + 16 + i * 12));
    }
    return doc.output('blob');
  }

  /* ---------------- résumé ----------------
     m = { name, headline, photo (jpeg data URL), contacts: [[text, url]], objective,
           experience: [{ role, org, when, dur, bullets }], education: [{ title, org, when }],
           skills: [[group, [items]]], docTitle } */
  function resume(m) {
    const doc = newDoc({ title: m.docTitle, author: m.name, subject: 'Résumé' });
    const p = pen(doc);
    const W = 612, H = 792, L = 54, R = W - 54, BOT = H - 50;
    let y = 60;
    const ensure = h => { if (y + h > BOT) { doc.addPage(); y = 54; } };
    let tx = L;
    if (m.photo) {
      try { doc.addImage(m.photo, 'JPEG', L, y, 58, 58); tx = L + 74; } catch {}
    }
    p.font('m', 22).text(m.name, tx, y + 24);
    if (m.headline) p.font('r', 11, GREY).text(m.headline, tx, y + 42);
    let cy = y + (m.photo ? 76 : 62);
    if (!m.photo) cy = y + (m.headline ? 62 : 44);
    // contacts on one line, separated by dots; wraps when needed
    p.font('r', 9.5, BODY);
    let cx = L;
    m.contacts.forEach(([t, url], i) => {
      const sep = i ? '   ·   ' : '';
      const w = p.w(sep + t);
      if (cx + w > R) { cx = L; cy += 14; }
      else if (sep) { p.font('r', 9.5, FAINT).text(sep, cx, cy); cx += p.w(sep); }
      p.font('r', 9.5, BODY);
      url ? p.link(t, cx, cy, url) : p.text(t, cx, cy);
      cx += p.w(t);
    });
    y = cy + 16;
    p.rule(L, y, R, 1.4);
    y += 8;

    const section = title => {
      ensure(48);
      y += 20;
      p.font('mono', 8.5, GREY).text(title.toUpperCase(), L, y, { charSpace: 1.2 });
      y += 6;
      p.rule(L, y, R, 0.5, [215, 215, 215]);
      y += 4;
    };

    if (m.objective) {
      section('Objective');
      p.font('r', 10, BODY);
      for (const ln of p.wrap(m.objective, R - L)) { y += 14; ensure(4); p.text(ln, L, y); }
    }
    if (m.experience.length) {
      section('Experience');
      m.experience.forEach((j, idx) => {
        p.font('r', 9.5, BODY);
        const bl = j.bullets.map(b => p.wrap(b, R - L - 14));
        ensure(44 + (bl[0] ? bl[0].length * 13 : 0));
        y += idx ? 20 : 16;
        p.font('b', 11).text(j.role, L, y);
        p.font('mono', 8.5, GREY).text(j.when, R, y, { align: 'right' });
        y += 14;
        p.font('r', 10, GREY).text(j.org, L, y);
        if (j.dur) p.font('mono', 8.5, FAINT).text(j.dur, R, y, { align: 'right' });
        y += 3;
        bl.forEach(lines => {
          lines.forEach((ln, i) => {
            y += 13; ensure(2);
            p.font('r', 9.5, BODY);
            if (!i) p.font('r', 9.5, FAINT).text('•', L + 2, y);
            p.font('r', 9.5, BODY).text(ln, L + 14, y);
          });
        });
      });
    }
    if (m.education.length) {
      section('Education');
      m.education.forEach((e, i) => {
        ensure(40);
        y += i ? 20 : 16;
        p.font('b', 10.5).text(e.title, L, y);
        p.font('mono', 8.5, GREY).text(e.when, R, y, { align: 'right' });
        y += 14;
        p.font('r', 10, GREY).text(e.org, L, y);
      });
    }
    if (m.skills.length) {
      section('Skills');
      for (const [g, items] of m.skills) {
        p.font('b', 9.5);
        const gw = 150;
        p.font('r', 9.5, BODY);
        const lines = p.wrap(items.join(', '), R - L - gw);
        ensure(lines.length * 13 + 10);
        y += 16;
        p.font('b', 9.5).text(g, L, y);
        p.font('r', 9.5, BODY);
        lines.forEach((ln, i) => p.text(ln, L + gw, y + i * 13));
        y += (lines.length - 1) * 13;
      }
    }
    return doc.output('blob');
  }

  /* Hand the file to the user: share sheet on phones (Save to Files, Mail…), download elsewhere. */
  async function deliver(blob, name) {
    const file = new File([blob], name, { type: 'application/pdf' });
    const coarse = matchMedia('(pointer: coarse)').matches;
    if (coarse && navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ files: [file], title: name.replace(/\.pdf$/i, '') }); return 'shared'; }
      catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.rel = 'noopener';
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return 'downloaded';
  }
  const safeName = s => String(s).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, ' ').trim();

  window.CleanPDF = { ready, isReady, invoice, resume, deliver, safeName };
})();
