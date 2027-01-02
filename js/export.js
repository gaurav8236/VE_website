/* Print / PDF, Word download and backup files. */
(function () {
  function fileBase(doc) {
    const t = Store.TYPES[doc.type].label;
    const who = (doc.client.name || '').replace(/^M\/s\.?\s*/i, '').split(/\s+/).slice(0, 3).join(' ');
    return `${t} ${doc.number}${who ? ' - ' + who : ''}`.replace(/[\\/:*?"<>|]+/g, '-').trim();
  }

  /* ---------- Print / Save as PDF ---------- */
  function printDoc(doc) {
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${U.esc(fileBase(doc))}</title>
      <link rel="stylesheet" href="css/doc.css"></head><body>${Templates.render(doc)}</body></html>`;
    let frame = document.getElementById('print-frame');
    if (frame) frame.remove();
    frame = document.createElement('iframe');
    frame.id = 'print-frame';
    document.body.appendChild(frame);
    const oldTitle = document.title;
    frame.onload = () => {
      const w = frame.contentWindow;
      const go = () => {
        document.title = fileBase(doc); // Chrome uses this as the PDF file name
        w.focus();
        w.print();
        setTimeout(() => { document.title = oldTitle; }, 1000);
      };
      (w.document.fonts && w.document.fonts.ready ? w.document.fonts.ready : Promise.resolve()).then(() => setTimeout(go, 150));
    };
    frame.srcdoc = html;
  }

  /* ---------- Word (.doc, MHTML so the logo is embedded) ---------- */
  const WORD_CSS = `
    @page WordSection1 { size: 595.3pt 841.9pt; margin: 118pt 34pt 76pt 34pt; mso-header-margin: 22pt; mso-footer-margin: 16pt; mso-header: url("file:///C:/ve/header.htm") h1; mso-footer: url("file:///C:/ve/header.htm") f1; }
    div.WordSection1 { page: WordSection1; }
    body { font-family: Calibri, sans-serif; font-size: 11pt; }
    p { margin: 0; }
    table.grid { border-collapse: collapse; width: 100%; }
    table.grid td, table.grid th { border: solid windowtext 1.0pt; padding: 1.5pt 4pt; vertical-align: top; font-family: Calibri, sans-serif; font-size: 11pt; }
    table.kv td, table.tlist td { border: none; padding: 0 3pt 0 0; font-size: 11pt; vertical-align: top; }
    .b { font-weight: bold; } .c { text-align: center; } .r { text-align: right; }
    .title { text-align: center; font-weight: bold; font-size: 14pt; }
    .lab { font-weight: bold; }
    .mid { vertical-align: middle; } .bot { vertical-align: bottom; }
    .sign-space { height: 40pt; }
    .hl { background: yellow; mso-highlight: yellow; }
    .pi-center { text-align: center; font-weight: bold; }
    .pi-title { text-align: center; font-weight: bold; text-decoration: underline; letter-spacing: 3pt; margin: 8pt 0 2pt; }
    .pi-head, .pi-letter, .pi-terms, .pi-sign, table.pi-bank { margin-left: 24pt; }
    .pi-letter, .pi-terms { margin-top: 10pt; } .pi-sign { margin-top: 30pt; font-weight: bold; }
    .pi-tail.newpage { page-break-before: always; }
    table.pi-bank { margin-top: 18pt; font-weight: bold; } table.pi-bank td { border: none; padding: 0 4pt 0 0; vertical-align: top; }
  `;

  // Simplified markup for Word: Word does not understand flexbox or fixed positioning.
  function wordHeader(S, underline) {
    const c = S.company, e = U.esc;
    return `<table style="width:100%;border-collapse:collapse;border-bottom:solid #1C448B 2.25pt"><tr>
      <td style="width:28%;vertical-align:top;padding:0 0 4pt 0">
        <img src="file:///C:/ve/logo.png" width="80" height="51"><br>
        <span style="font-size:8pt;font-weight:bold">GSTIN : ${e(c.gstin)}</span></td>
      <td style="vertical-align:top;text-align:center;padding:0 0 4pt 0">
        <p style="text-align:center"><span style="color:#1C448B;font-size:23pt;font-weight:bold;${underline ? 'text-decoration:underline' : ''}">${e(c.name)}</span></p>
        <p style="text-align:center;font-family:'Lucida Sans Unicode';font-size:7.5pt"><span style="color:#1C448B">&#9673;</span> ${e(c.tagline1)}<br><span style="color:#1C448B">&#9673;</span> ${e(c.tagline2)}</p></td>
      <td style="width:18%"></td></tr></table>`;
  }
  function wordFooter(S) {
    const c = S.company, e = U.esc;
    return `<div style="border-top:solid #1C448B 2.25pt;padding-top:3pt;text-align:center">
      <p style="text-align:center;font-size:9.5pt"><b>Office Address :- ${e(c.address)}</b></p>
      <p style="text-align:center;font-size:9.5pt">Mob. ${e(c.phone)}, Email : <a href="mailto:${e(c.email)}">${e(c.email)}</a></p></div>`;
  }

  function wordBody(doc) {
    // reuse the print template, then strip the letterhead parts (Word gets its own header/footer)
    const tmp = document.createElement('div');
    tmp.innerHTML = Templates.render(doc);
    const body = tmp.querySelector('.lh-body');
    // nested key/value blocks: Word handles plain paragraphs better than divs with borders
    body.querySelectorAll('.blk').forEach(b => {
      const lines = [...b.children].map(x => x.innerHTML).join('<br>');
      b.outerHTML = `<p style="padding:1.5pt 4pt">${lines}</p>`;
    });
    body.querySelectorAll('td.left').forEach(td => td.style.padding = '0');
    body.querySelectorAll('table.grid').forEach(t => { t.setAttribute('border', '1'); t.setAttribute('cellspacing', '0'); t.setAttribute('cellpadding', '3'); t.setAttribute('width', '100%'); });
    body.querySelectorAll('.sign-space').forEach(s => s.outerHTML = '<p>&nbsp;</p><p>&nbsp;</p>');
    return body.innerHTML;
  }

  function b64utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  }
  const wrap76 = (s) => s.replace(/(.{76})/g, '$1\r\n');

  function wordDoc(doc) {
    download(fileBase(doc) + '.doc', buildWordMht(doc), 'application/msword');
  }

  function buildWordMht(doc) {
    const S = Store.settings, underline = doc.type !== 'quotation';
    const html = `<html xmlns:v="urn:schemas-microsoft-com:vml" xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"><title>${U.esc(fileBase(doc))}</title>
<!--[if gte mso 9]><xml><w:WordDocument><w:View>Print</w:View><w:Zoom>100</w:Zoom></w:WordDocument></xml><![endif]-->
<style>${WORD_CSS}</style></head>
<body><div class="WordSection1">
${wordBody(doc)}
<p style="font-size:1pt;line-height:1pt;margin:0">&nbsp;</p>
</div></body></html>`;
    const header = `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word" xmlns="http://www.w3.org/TR/REC-html40">
<head><meta charset="utf-8"></head><body>
<div style="mso-element:header" id="h1">${wordHeader(S, underline)}</div>
<div style="mso-element:footer" id="f1">${wordFooter(S)}</div>
</body></html>`;
    const logoB64 = window.VE_LOGO.split(',')[1];
    const B = '----=_NextPart_VE_DOC';
    const mht = [
      'MIME-Version: 1.0',
      `Content-Type: multipart/related; boundary="${B}"; type="text/html"`,
      '',
      '--' + B,
      'Content-Location: file:///C:/ve/doc.htm',
      'Content-Transfer-Encoding: base64',
      'Content-Type: text/html; charset="utf-8"',
      '',
      wrap76(b64utf8(html)),
      '',
      '--' + B,
      'Content-Location: file:///C:/ve/header.htm',
      'Content-Transfer-Encoding: base64',
      'Content-Type: text/html; charset="utf-8"',
      '',
      wrap76(b64utf8(header)),
      '',
      '--' + B,
      'Content-Location: file:///C:/ve/logo.png',
      'Content-Transfer-Encoding: base64',
      'Content-Type: image/png',
      '',
      wrap76(logoB64),
      '',
      '--' + B + '--',
      '',
    ].join('\r\n');
    return mht;
  }

  function download(name, content, type) {
    const blob = content instanceof Blob ? content : new Blob([content], { type: type || 'application/octet-stream' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function backup() {
    download(`VE-backup-${U.todayISO()}.json`, Store.exportAll(), 'application/json');
  }

  window.Exporter = { printDoc, wordDoc, buildWordMht, backup, download, fileBase };
})();
