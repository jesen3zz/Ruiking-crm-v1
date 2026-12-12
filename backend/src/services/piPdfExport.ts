const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn, execFileSync } = require('child_process');
const moment = require('moment');
const { getTradeProfile, resolveBankAccount, getBrandLogoFileInfo } = require('@/services/tradeProfileService');

function findChrome(): string | null {
  const envCandidates = [
    process.env.CHROME_BIN,
    process.env.PUPPETEER_EXECUTABLE_PATH,
    process.env.GOOGLE_CHROME_BIN,
  ];
  for (const candidate of envCandidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  const platformPaths = [
    // macOS
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    // Windows Chrome & Edge
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    path.join(process.env.LOCALAPPDATA || '', 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  for (const p of platformPaths) {
    if (p && fs.existsSync(p)) return p;
  }
  const lookupCmd = process.platform === 'win32' ? 'where' : 'which';
  const names =
    process.platform === 'win32'
      ? ['chrome', 'msedge']
      : ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser'];
  for (const name of names) {
    try {
      const resolved = execFileSync(lookupCmd, [name], { encoding: 'utf8' })
        .split(/\r?\n/)[0]
        .trim();
      if (resolved && fs.existsSync(resolved)) return resolved;
    } catch {
      // ignore
    }
  }
  return null;
}

function escapeHtml(str: unknown): string {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function imageToDataUri(imgPath?: string): string {
  if (!imgPath || typeof imgPath !== 'string') return '';
  if (imgPath.startsWith('data:') || /^https?:\/\//i.test(imgPath)) return imgPath;
  if (imgPath.startsWith('/uploads/')) {
    const localPath = path.join(__dirname, '../public', imgPath);
    if (fs.existsSync(localPath)) {
      const ext = path.extname(localPath).toLowerCase().replace('.', '');
      const mime = ext === 'jpg' || ext === 'jpeg' ? 'image/jpeg' : ext === 'webp' ? 'image/webp' : 'image/png';
      const b64 = fs.readFileSync(localPath).toString('base64');
      return `data:${mime};base64,${b64}`;
    }
  }
  return '';
}

export interface TradeExportOptions {
  amountMode?: 'full' | 'deposit';
}

function renderTradeHtml(
  doc: any,
  docType: 'QUOTATION' | 'PROFORMA INVOICE' | 'COMMERCIAL INVOICE',
  profile: any,
  options: TradeExportOptions = {}
): string {
  const client = typeof doc.client === 'object' && doc.client ? doc.client : {};
  const createdBy = typeof doc.createdBy === 'object' && doc.createdBy ? doc.createdBy : {};
  const isPi = docType === 'PROFORMA INVOICE';
  const isCi = docType === 'COMMERCIAL INVOICE';
  const isDepositOnly = isPi && options.amountMode === 'deposit';
  const depositPercent = Number(doc.depositPercent ?? 30);
  const docNo = isCi
    ? `INV-${doc.year}-${String(doc.number).padStart(4, '0')}`
    : isPi
    ? doc.piCode || `PI-${doc.year}-${String(doc.number).padStart(4, '0')}`
    : doc.quoteCode || `QT-${doc.year}-${String(doc.number).padStart(4, '0')}`;
  const docTitle = isCi
    ? 'Commercial Invoice'
    : isDepositOnly
    ? `Proforma Invoice — Deposit (${depositPercent}%)`
    : isPi
    ? 'Proforma Invoice'
    : 'Quotation';
  const docNoLabel = isCi ? 'Invoice No.' : isPi ? 'PI No.' : 'Quote No.';

  const currency = String(doc.currency || 'USD').toUpperCase();
  const CURRENCY_SYM: Record<string, string> = {
    USD: '$',
    CNY: '¥',
    RMB: '¥',
    JPY: '¥',
    EUR: '€',
    GBP: '£',
    HKD: 'HK$',
    AUD: 'A$',
    CAD: 'C$',
    SGD: 'S$',
    KRW: '₩',
    RUB: '₽',
  };
  const sym = CURRENCY_SYM[currency] || `${currency} `;
  const items = doc.items || [];
  let sumCbm = 0;
  let sumGw = 0;
  let sumUsd = 0;

  const rowsHtml = items
    .map((it: any, idx: number) => {
      const qty = Number(it.quantity || 1);
      const cbmUnit = Number(it.cbmPerUnit || 0);
      const gwUnit = Number(it.gwPerUnit || 0);
      const rowCbm = cbmUnit * qty;
      const rowGw = gwUnit * qty;
      const unitPrice = Number(it.price || 0);
      const rowTotal = unitPrice * qty;
      sumCbm += rowCbm;
      sumGw += rowGw;
      sumUsd += rowTotal;

      const imgUri = imageToDataUri(it.image);
      const specHtml = escapeHtml(it.specification || it.description || '').replace(/\n/g, '<br/>');

      return `
        <tr>
          <td class="c">${idx + 1}</td>
          <td class="c img-cell">${imgUri ? `<img src="${imgUri}" />` : ''}</td>
          <td class="c bold">${escapeHtml(it.model || it.productSnapshot?.sku || '')}</td>
          <td class="c">${escapeHtml(it.itemName || '')}</td>
          <td class="l spec">${specHtml}</td>
          <td class="c">${it.pkgL || ''}</td>
          <td class="c">${it.pkgW || ''}</td>
          <td class="c">${it.pkgH || ''}</td>
          <td class="c">${cbmUnit.toFixed(2)}</td>
          <td class="c">${gwUnit.toFixed(2)}</td>
          <td class="c">${rowCbm.toFixed(2)}</td>
          <td class="c">${rowGw.toFixed(2)}</td>
          <td class="c">${sym}${unitPrice.toFixed(2)}</td>
          <td class="c">${qty}</td>
          <td class="c bold">${sym}${rowTotal.toFixed(2)}</td>
        </tr>
      `;
    })
    .join('');

  const depositAmount = Number(((sumUsd * depositPercent) / 100).toFixed(2));
  const balanceAmount = Math.max(0, Number((sumUsd - depositAmount).toFixed(2)));
  const logoAsset = getBrandLogoFileInfo(profile);
  const logoDataUri = logoAsset.dataUri;
  const bank =
    doc.bankAccountSnapshot && (doc.bankAccountSnapshot.bankName || doc.bankAccountSnapshot.accountNo)
      ? doc.bankAccountSnapshot
      : resolveBankAccount(profile, doc.bankAccountId, currency);

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: A4 landscape; margin: 9mm 8mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, "PingFang SC", "Microsoft YaHei", sans-serif; color: #111; margin: 0; font-size: 10px; }
  .brand { text-align: center; margin-bottom: 6px; }
  .brand-logo { font-size: 24px; font-weight: 800; letter-spacing: 6px; color: #2b8a8a; line-height: 1.1; }
  .brand-name { font-size: 14px; font-weight: 700; margin-top: 2px; }
  .brand-addr { font-size: 9px; color: #444; line-height: 1.35; margin-top: 2px; }
  .meta-table { width: 100%; border-collapse: collapse; margin-top: 6px; font-size: 9.5px; }
  .meta-table td { padding: 2px 4px; vertical-align: top; }
  .trade-term { padding: 4px; font-weight: 600; font-size: 9.5px; border-bottom: 1px solid #999; }
  .doc-title { text-align: center; font-size: 14px; font-weight: 700; font-style: italic; margin: 6px 0; }
  table.grid { width: 100%; border-collapse: collapse; table-layout: fixed; }
  table.grid th, table.grid td { border: 1px solid #555; padding: 4px 3px; word-wrap: break-word; }
  table.grid th { background: #b4c6e7; font-size: 9px; text-align: center; font-weight: 700; }
  table.grid td { font-size: 8.8px; vertical-align: middle; }
  .c { text-align: center; }
  .l { text-align: left; }
  .r { text-align: right; }
  .bold { font-weight: 700; }
  .spec { line-height: 1.35; }
  .img-cell img { max-width: 66px; max-height: 66px; object-fit: contain; display: block; margin: 0 auto; }
  .total-row td { background: #f2f5fa; font-weight: 700; font-size: 9.5px; }
  .footer-box { margin-top: 10px; display: flex; justify-content: space-between; font-size: 9.5px; gap: 16px; }
  .footer-left { flex: 1; }
  .footer-right { width: 260px; border: 1px solid #888; padding: 6px 10px; background: #fafafa; }
  .sign-row { margin-top: 18px; display: flex; justify-content: space-between; font-size: 9.5px; }
  .sign-col { width: 42%; border-top: 1px solid #333; padding-top: 4px; }
</style>
</head>
<body>
  <div class="brand">
    ${
      logoDataUri
        ? `<div style="margin-bottom:4px;"><img src="${logoDataUri}" style="max-height:44px;max-width:220px;object-fit:contain;" /></div>`
        : ''
    }
    <div class="brand-name">${escapeHtml(profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD')}</div>
    <div class="brand-addr">
      ${escapeHtml(profile.operationAddress || '')}<br/>
      ${escapeHtml(profile.factoryAddress || '')}
    </div>
  </div>

  <table class="meta-table">
    <tr>
      <td style="width:32%"><b>TO:</b> ${escapeHtml(client.name || '')}</td>
      <td style="width:42%"><b>From:</b> ${escapeHtml(doc.fromName || createdBy.name || '')}</td>
      <td style="width:26%"><b>${docNoLabel}:</b> ${escapeHtml(docNo)}${isPi && doc.version > 1 ? ` (V${doc.version})` : ''}</td>
    </tr>
    <tr>
      <td><b>Company Name:</b> ${escapeHtml(client.name || '')}</td>
      <td><b>Company Name:</b> ${escapeHtml(profile.companyNameEn || '')}</td>
      <td><b>Client Code:</b> ${escapeHtml(doc.clientCode || '')}</td>
    </tr>
    <tr>
      <td><b>Phone NO.:</b> ${escapeHtml(client.phone || '')}</td>
      <td><b>Phone NO.:</b> ${escapeHtml(doc.fromPhone || '')}</td>
      <td><b>Date:</b> ${moment(doc.date || new Date()).format('YYYY/MM/DD')}</td>
    </tr>
    <tr>
      <td><b>Email:</b> ${escapeHtml(client.email || '')}</td>
      <td><b>Email:</b> ${escapeHtml(doc.fromEmail || createdBy.email || '')}</td>
      <td><b>${isCi ? 'Payment Status:' : 'Valid:'}</b> ${isCi ? 'PAID IN FULL' : `${doc.validDays || 15} days`}</td>
    </tr>
  </table>

  <div class="trade-term">
    Trade Term: ${escapeHtml(doc.tradeTerm || profile.defaultTradeTerm || '')}
  </div>

  <div class="doc-title">${docTitle}</div>

  <table class="grid">
    <thead>
      <tr>
        <th rowspan="2" style="width:3%">No.</th>
        <th rowspan="2" style="width:8%">Picture</th>
        <th rowspan="2" style="width:7%">Model</th>
        <th rowspan="2" style="width:11%">Description</th>
        <th rowspan="2" style="width:22%">Specification</th>
        <th colspan="3" style="width:11%">PKGS/(mm)</th>
        <th style="width:5.5%">CBM / Unit</th>
        <th style="width:5.5%">G.W / Unit</th>
        <th style="width:5.5%">Total CBM</th>
        <th style="width:5.5%">TOTAL G.W</th>
        <th style="width:6%">Unit Price</th>
        <th style="width:4%">QTY</th>
        <th style="width:6%">Total Price</th>
      </tr>
      <tr>
        <th>L</th>
        <th>W</th>
        <th>H</th>
        <th>m³</th>
        <th>KGs</th>
        <th>m³</th>
        <th>KGs</th>
        <th>${escapeHtml(currency)}</th>
        <th>Unit</th>
        <th>${escapeHtml(currency)}</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="total-row">
        <td colspan="10" class="r">${isDepositOnly ? 'ORDER TOTAL (FOR REFERENCE)' : 'TOTAL'}</td>
        <td class="c">${sumCbm.toFixed(2)}</td>
        <td class="c">${sumGw.toFixed(2)}</td>
        <td></td>
        <td></td>
        <td class="c">${sym}${sumUsd.toFixed(2)}</td>
      </tr>
      ${
        isDepositOnly
          ? `<tr class="total-row" style="background:#fffbe6;">
              <td colspan="14" class="r" style="color:#ad6800;">DEPOSIT PAYABLE NOW (${depositPercent}% T/T ADVANCE)</td>
              <td class="c" style="color:#ad6800;font-size:10.5px;">${sym}${depositAmount.toFixed(2)}</td>
            </tr>`
          : ''
      }
    </tbody>
  </table>

  <div class="footer-box">
    <div class="footer-left">
      ${doc.notes ? `<div><b>Notes / Remarks:</b> ${escapeHtml(doc.notes)}</div>` : ''}
      ${
        isDepositOnly
          ? `<div style="margin-top:4px;color:#ad6800;font-weight:600;">Payment Term: ${depositPercent}% T/T deposit (${sym}${depositAmount.toFixed(2)}) payable now to initiate production/procurement.</div>`
          : isPi
          ? `<div style="margin-top:4px;color:#444;">Payment Term: ${depositPercent}% T/T deposit in advance before production, ${100 - depositPercent}% balance paid before shipment.</div>`
          : ''
      }
      ${
        bank && (bank.accountNo || bank.bankName)
          ? `<div style="margin-top:6px;padding:6px 8px;border:1px solid #bbb;background:#fbfdff;font-size:8.8px;line-height:1.45;">
              <b>${escapeHtml(bank.currency || currency)} Remittance Bank Details${bank.label ? ` (${escapeHtml(bank.label)})` : ''}:</b><br/>
              Beneficiary: ${escapeHtml(bank.beneficiary || profile.companyNameEn || '')}<br/>
              Bank Name: ${escapeHtml(bank.bankName || '')}${bank.swiftCode ? ` &nbsp;|&nbsp; SWIFT: <b>${escapeHtml(bank.swiftCode)}</b>` : ''}<br/>
              ${bank.accountNo ? `Account No.: <b>${escapeHtml(bank.accountNo)}</b><br/>` : ''}
              ${bank.bankAddress ? `Bank Address: ${escapeHtml(bank.bankAddress)}<br/>` : ''}
              ${bank.notes ? `<span style="color:#666">${escapeHtml(bank.notes)}</span>` : ''}
            </div>`
          : ''
      }
    </div>
    ${
      isDepositOnly
        ? `<div class="footer-right" style="border-color:#faad14;background:#fffbe6;">
            <div style="font-size:10.5px;font-weight:700;color:#ad6800;">Deposit Payable (${depositPercent}%):</div>
            <div style="margin-top:6px;font-size:15px;font-weight:800;color:#ad6800;text-align:right;">${sym}${depositAmount.toFixed(2)} ${escapeHtml(currency)}</div>
            <div style="margin-top:4px;font-size:8.5px;color:#666;">Production starts upon receipt of this deposit.</div>
          </div>`
        : isPi
        ? `<div class="footer-right">
            <div>Total Amount (${escapeHtml(currency)}): <b style="float:right">${sym}${sumUsd.toFixed(2)}</b></div>
            <div style="margin-top:4px">Deposit (${depositPercent}%): <b style="float:right;color:#1677ff">${sym}${depositAmount.toFixed(2)}</b></div>
            <div style="margin-top:4px">Balance (${100 - depositPercent}%): <b style="float:right">${sym}${balanceAmount.toFixed(2)}</b></div>
          </div>`
        : isCi
        ? `<div class="footer-right">
            <div>Total Invoice Amount (${escapeHtml(currency)}): <b style="float:right">${sym}${sumUsd.toFixed(2)}</b></div>
            <div style="margin-top:4px">Amount Paid: <b style="float:right;color:#389e0d">${sym}${sumUsd.toFixed(2)}</b></div>
            <div style="margin-top:4px">Balance Due: <b style="float:right">${sym}0.00</b></div>
          </div>`
        : ''
    }
  </div>

  ${
    isPi || isCi
      ? `<div class="sign-row">
          <div class="sign-col">Confirmed &amp; Signed by Buyer:</div>
          <div class="sign-col">Authorized Signature (${escapeHtml(profile.brandLogoText || 'RUIKING')}):</div>
        </div>`
      : ''
  }
</body>
</html>`;
}

export async function generateTradePdfBuffer(
  doc: any,
  docType: 'QUOTATION' | 'PROFORMA INVOICE' | 'COMMERCIAL INVOICE',
  options: TradeExportOptions = {}
): Promise<Buffer> {
  const profile = await getTradeProfile();
  const chrome = findChrome();
  if (!chrome) {
    throw new Error('未检测到本机 Chrome/Chromium，无法生成 PDF');
  }

  const tmpDir = path.join(__dirname, '..', '..', '.tmp-pdf');
  fs.mkdirSync(tmpDir, { recursive: true });
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const htmlPath = path.join(tmpDir, `doc_${stamp}.html`);
  const pdfPath = path.join(tmpDir, `doc_${stamp}.pdf`);
  const userDataDir = path.join(tmpDir, `chrome_${stamp}`);
  fs.mkdirSync(userDataDir, { recursive: true });

  const html = renderTradeHtml(doc, docType, profile, options);
  fs.writeFileSync(htmlPath, html, 'utf8');

  const args = [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--disable-setuid-sandbox',
    '--disable-dev-shm-usage',
    `--user-data-dir=${userDataDir}`,
    '--no-pdf-header-footer',
    `--print-to-pdf=${pdfPath}`,
    pathToFileURL(htmlPath).href,
  ];

  await new Promise<void>((resolve, reject) => {
    const child = spawn(chrome, args, { stdio: 'ignore' });
    const timer = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      resolve();
    }, 30000);
    child.on('exit', () => {
      clearTimeout(timer);
      resolve();
    });
    child.on('error', (err: any) => {
      clearTimeout(timer);
      reject(err);
    });
  });

  if (!fs.existsSync(pdfPath)) {
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
      fs.unlinkSync(htmlPath);
    } catch {
      // ignore
    }
    throw new Error('PDF 生成失败');
  }

  const buffer = fs.readFileSync(pdfPath);
  try {
    fs.unlinkSync(htmlPath);
    fs.unlinkSync(pdfPath);
    fs.rmSync(userDataDir, { recursive: true, force: true });
  } catch {
    // ignore
  }
  return buffer;
}

module.exports = { generateTradePdfBuffer };
