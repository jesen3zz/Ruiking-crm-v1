const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { spawn, execFileSync } = require('child_process');
const ExcelJS = require('exceljs');
const moment = require('moment');
const { getTradeProfile, getBrandLogoFileInfo } = require('@/services/tradeProfileService');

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
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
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
      return `data:${mime};base64,${fs.readFileSync(localPath).toString('base64')}`;
    }
  }
  return '';
}

async function htmlToPdfBuffer(html: string): Promise<Buffer> {
  const chrome = findChrome();
  if (!chrome) throw new Error('未检测到本机 Chrome/Chromium，无法生成 PDF');
  const tmpDir = path.join(__dirname, '..', '..', '.tmp-pdf');
  fs.mkdirSync(tmpDir, { recursive: true });
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const htmlPath = path.join(tmpDir, `ft_${stamp}.html`);
  const pdfPath = path.join(tmpDir, `ft_${stamp}.pdf`);
  const userDataDir = path.join(tmpDir, `chrome_${stamp}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  fs.writeFileSync(htmlPath, html, 'utf8');

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      chrome,
      [
        '--headless=new',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        `--user-data-dir=${userDataDir}`,
        '--no-pdf-header-footer',
        `--print-to-pdf=${pdfPath}`,
        pathToFileURL(htmlPath).href,
      ],
      { stdio: 'ignore' }
    );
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

const STATUS_LABEL: Record<string, string> = {
  pending: '待排产/待采购',
  in_progress: '生产/采购中',
  ready: '生产/备货完成',
  cancelled: '已取消',
};

/**
 * 1. 导出生产/采购跟单总表 Excel（发给内部跟单团队或主管复盘，不含客户美金价）
 */
export async function buildFulfillmentSummaryWorkbook(tasks: any[], title = '生产采购跟单总表') {
  const profile = await getTradeProfile();
  const logoAsset = getBrandLogoFileInfo(profile);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(title);
  const colDefs = [
    { header: '跟单号', key: 'taskNo', width: 18 },
    { header: '来源 PI / 版本', key: 'piNo', width: 20 },
    { header: '客户', key: 'client', width: 16 },
    { header: '供货方式', key: 'supplyType', width: 12 },
    { header: '供应商 / 工厂', key: 'supplier', width: 22 },
    { header: '产品图片', key: 'picture', width: 14 },
    { header: '型号 & 产品名称', key: 'itemName', width: 28 },
    { header: '规格与配件定制要求', key: 'spec', width: 38 },
    { header: '数量', key: 'qty', width: 10 },
    { header: '采购/成本单价(RMB)', key: 'cost', width: 18 },
    { header: '采购总价(RMB)', key: 'costTotal', width: 16 },
    { header: '预计备货交期', key: 'dueDate', width: 14 },
    { header: '跟单状态', key: 'status', width: 14 },
    { header: 'PI 变更提醒', key: 'alert', width: 24 },
    { header: '跟单备注', key: 'notes', width: 24 },
  ];
  colDefs.forEach((c, idx) => {
    ws.getColumn(idx + 1).width = c.width;
  });

  const thinBorder = {
    top: { style: 'thin' },
    left: { style: 'thin' },
    bottom: { style: 'thin' },
    right: { style: 'thin' },
  };

  // Rows 1-2: Branded Logo + Company & Report Title Header
  ws.getRow(1).height = 28;
  ws.getRow(2).height = 24;
  if (logoAsset.filePath && logoAsset.extension) {
    ws.mergeCells('A1:C2');
    const logoId = wb.addImage({ filename: logoAsset.filePath, extension: logoAsset.extension });
    ws.addImage(logoId, {
      tl: { col: 0.15, row: 0.15 },
      ext: { width: 196, height: 44 },
    });
    ws.mergeCells('D1:O1');
    ws.getCell('D1').value = `${profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD'} — ${title}`;
    ws.getCell('D1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF148F8A' } };
    ws.getCell('D1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('D2:O2');
    ws.getCell('D2').value = `导出日期：${moment().format('YYYY-MM-DD HH:mm')} ｜ 共 ${tasks.length} 条跟单任务`;
    ws.getCell('D2').font = { name: 'Arial', size: 9.5, color: { argb: 'FF555555' } };
    ws.getCell('D2').alignment = { horizontal: 'center', vertical: 'middle' };
  } else {
    ws.mergeCells('A1:O1');
    ws.getCell('A1').value = `${profile.companyNameEn || ''} — ${title}`;
    ws.getCell('A1').font = { name: 'Arial', size: 13, bold: true, color: { argb: 'FF148F8A' } };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
    ws.mergeCells('A2:O2');
    ws.getCell('A2').value = `导出日期：${moment().format('YYYY-MM-DD HH:mm')} ｜ 共 ${tasks.length} 条跟单任务`;
    ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle' };
  }

  // Row 3: Table Column Headers
  const headerRow = ws.getRow(3);
  headerRow.height = 24;
  colDefs.forEach((c, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = c.header;
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9E1F2' } };
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    cell.border = thinBorder;
  });

  tasks.forEach((t, idx) => {
    const r = idx + 4;
    const piLabel = t.pi
      ? `${t.pi.piCode || `PI-${t.pi.year}-${String(t.pi.number).padStart(4, '0')}`} V${t.pi.version || 1}`
      : '-';
    const qty = Number(t.quantity || 0);
    const cost = Number(t.purchasePriceCny || 0);

    const rowValues = [
      t.taskNo,
      piLabel,
      t.clientName || t.client?.name || '-',
      t.supplyType === 'outsourced' ? '外购采购' : '自产生产',
      t.supplierName || '-',
      '',
      t.itemName,
      t.description || '',
      qty,
      cost,
      Number((qty * cost).toFixed(2)),
      t.expectedReadyDate ? moment(t.expectedReadyDate).format('YYYY-MM-DD') : '',
      STATUS_LABEL[t.status] || t.status,
      t.changeAlert && t.changeAlert !== 'none' ? t.changeDetail || '有变更' : '',
      t.notes || '',
    ];

    const row = ws.getRow(r);
    row.height = 64;
    rowValues.forEach((val, cIdx) => {
      const cell = row.getCell(cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Arial', size: 9.5 };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: cIdx + 1 === 8 || cIdx + 1 === 15 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
    });

    const imgPath = t.product?.image || '';
    if (imgPath && imgPath.startsWith('/uploads/')) {
      const localPath = path.join(__dirname, '../public', imgPath);
      if (fs.existsSync(localPath)) {
        const ext = path.extname(localPath).toLowerCase().replace('.', '');
        const imgExt = ext === 'jpg' ? 'jpeg' : ext;
        if (imgExt === 'png' || imgExt === 'jpeg' || imgExt === 'gif') {
          const imageId = wb.addImage({ filename: localPath, extension: imgExt });
          ws.addImage(imageId, {
            tl: { col: 5.1, row: r - 0.92 },
            ext: { width: 72, height: 72 },
          });
        }
      }
    }
  });

  return wb;
}

/**
 * 2. 单条生产通知单 / 采购订单 PDF（直接发给工厂车间或外部供应商，严格隐藏客户美金售价！）
 */
export async function generateWorkOrderPdfBuffer(task: any): Promise<Buffer> {
  const profile = await getTradeProfile();
  const logoAsset = getBrandLogoFileInfo(profile);
  const isOutsourced = task.supplyType === 'outsourced';
  const title = isOutsourced ? '外购采购下单通知单 (Purchase Order)' : '工厂生产排产通知单 (Production Order)';
  const piCode = task.pi
    ? `${task.pi.piCode || `PI-${task.pi.year}-${String(task.pi.number).padStart(4, '0')}`} (V${task.pi.version || 1})`
    : '-';
  const imgUri = imageToDataUri(task.product?.image);
  const qty = Number(task.quantity || 1);
  const cost = Number(task.purchasePriceCny || 0);
  const specHtml = escapeHtml(task.description || '').replace(/\n/g, '<br/>');

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: A4 portrait; margin: 14mm 12mm; }
  body { font-family: "PingFang SC", "Microsoft YaHei", Arial, sans-serif; color: #111; font-size: 12px; }
  .head { text-align: center; border-bottom: 2px solid #2b8a8a; padding-bottom: 8px; margin-bottom: 14px; }
  .brand { font-size: 20px; font-weight: 800; letter-spacing: 4px; color: #2b8a8a; }
  .title { font-size: 16px; font-weight: 700; margin-top: 6px; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 14px; }
  .meta td { padding: 5px 6px; border: 1px solid #d9d9d9; font-size: 11.5px; }
  .meta td.k { background: #f5f7fa; font-weight: 600; width: 18%; }
  .grid { width: 100%; border-collapse: collapse; margin-top: 8px; }
  .grid th, .grid td { border: 1px solid #666; padding: 8px 6px; vertical-align: middle; }
  .grid th { background: #d9e1f2; text-align: center; font-size: 11.5px; }
  .c { text-align: center; }
  .spec { line-height: 1.5; font-size: 11px; }
  .img-box img { max-width: 100px; max-height: 100px; object-fit: contain; }
  .alert { margin-top: 12px; padding: 8px 10px; background: #fff2f0; border: 1px solid #ffccc7; color: #cf1322; font-weight: 600; }
  .sign { margin-top: 36px; display: flex; justify-content: space-between; }
  .sign div { width: 42%; border-top: 1px solid #333; padding-top: 6px; font-size: 11.5px; }
</style>
</head>
<body>
  <div class="head">
    ${
      logoAsset.dataUri
        ? `<div style="margin-bottom:6px;"><img src="${logoAsset.dataUri}" style="max-height:42px;max-width:210px;object-fit:contain;" /></div>`
        : ''
    }
    <div style="font-size:12px;color:#444;font-weight:600;">${escapeHtml(profile.companyNameEn || '')}</div>
    <div class="title">${title}</div>
  </div>

  <table class="meta">
    <tr>
      <td class="k">跟单编号</td><td>${escapeHtml(task.taskNo)}</td>
      <td class="k">关联订单 (PI)</td><td>${escapeHtml(piCode)}</td>
    </tr>
    <tr>
      <td class="k">${isOutsourced ? '采购供应商' : '生产工厂'}</td><td><b>${escapeHtml(task.supplierName || '待指定')}</b></td>
      <td class="k">要求完工/交期</td><td><b>${task.expectedReadyDate ? moment(task.expectedReadyDate).format('YYYY-MM-DD') : '尽快确认'}</b></td>
    </tr>
    <tr>
      <td class="k">当前状态</td><td>${escapeHtml(STATUS_LABEL[task.status] || task.status)}</td>
      <td class="k">打印日期</td><td>${moment().format('YYYY-MM-DD')}</td>
    </tr>
  </table>

  <table class="grid">
    <thead>
      <tr>
        <th style="width:16%">产品图片</th>
        <th style="width:22%">型号与品名</th>
        <th style="width:36%">规格参数与配件定制要求</th>
        <th style="width:10%">数量</th>
        ${isOutsourced ? '<th style="width:16%">采购单价 / 小计(RMB)</th>' : '<th style="width:16%">包装尺寸(mm)</th>'}
      </tr>
    </thead>
    <tbody>
      <tr>
        <td class="c img-box">${imgUri ? `<img src="${imgUri}" />` : '无图片'}</td>
        <td class="c"><b>${escapeHtml(task.itemName)}</b></td>
        <td class="spec">${specHtml || '-'}</td>
        <td class="c"><b style="font-size:15px">${qty}</b></td>
        ${
          isOutsourced
            ? `<td class="c">¥${cost.toFixed(2)}<br/><b>合计: ¥${(cost * qty).toFixed(2)}</b></td>`
            : `<td class="c">${task.product?.pkgLengthMm || '-'} × ${task.product?.pkgWidthMm || '-'} × ${task.product?.pkgHeightMm || '-'}<br/>G.W: ${task.product?.gwPerUnitKg || '-'}kg</td>`
        }
      </tr>
    </tbody>
  </table>

  ${task.notes ? `<div style="margin-top:12px"><b>跟单特别备注：</b>${escapeHtml(task.notes)}</div>` : ''}
  ${task.changeAlert && task.changeAlert !== 'none' ? `<div class="alert">⚠ PI 变更提醒：${escapeHtml(task.changeDetail)}</div>` : ''}

  <div class="sign">
    <div>跟单 / 采购经办人签字：</div>
    <div>${isOutsourced ? '供应商确认盖章：' : '生产车间负责人签字：'}</div>
  </div>
</body>
</html>`;

  return htmlToPdfBuffer(html);
}

/**
 * 3. 箱单 (Packing List) PDF（基于 PI 明细与箱规自动汇总件数、CBM、毛重 G.W、净重 N.W）
 */
export async function generatePackingListPdfBuffer(pi: any): Promise<Buffer> {
  const profile = await getTradeProfile();
  const logoAsset = getBrandLogoFileInfo(profile);
  const client = typeof pi.client === 'object' && pi.client ? pi.client : {};
  const piCode = pi.piCode || `PI-${pi.year}-${String(pi.number).padStart(4, '0')}`;
  const plCode = piCode.replace(/^PI/i, 'PL').replace(/^RKPI/i, 'RKPL');
  const items = pi.items || [];

  let sumQty = 0;
  let sumCbm = 0;
  let sumGw = 0;
  let sumNw = 0;

  const rowsHtml = items
    .map((it: any, idx: number) => {
      const qty = Number(it.quantity) || 1;
      const cbmUnit = Number(it.cbmPerUnit) || 0;
      const gwUnit = Number(it.gwPerUnit) || 0;
      const prodObj = it.product && typeof it.product === 'object' ? it.product : null;
      const nwUnit = Number(prodObj?.nwPerUnitKg) || (gwUnit > 0 ? Math.max(0, gwUnit - 5) : 0);
      const rowCbm = cbmUnit * qty;
      const rowGw = gwUnit * qty;
      const rowNw = nwUnit * qty;

      sumQty += qty;
      sumCbm += rowCbm;
      sumGw += rowGw;
      sumNw += rowNw;

      const dims = it.pkgL && it.pkgW && it.pkgH ? `${it.pkgL}*${it.pkgW}*${it.pkgH}` : '-';

      return `
        <tr>
          <td class="c">${idx + 1}</td>
          <td class="c bold">${escapeHtml(it.model || it.productSnapshot?.sku || '')}</td>
          <td class="l">${escapeHtml(it.itemName || '')}</td>
          <td class="c">${qty} ${escapeHtml(it.unit || 'Unit')}</td>
          <td class="c">${qty} CTNS</td>
          <td class="c">${dims}</td>
          <td class="c">${nwUnit.toFixed(2)}</td>
          <td class="c">${rowNw.toFixed(2)}</td>
          <td class="c">${gwUnit.toFixed(2)}</td>
          <td class="c">${rowGw.toFixed(2)}</td>
          <td class="c">${rowCbm.toFixed(3)}</td>
        </tr>
      `;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<style>
  @page { size: A4 landscape; margin: 10mm 8mm; }
  body { font-family: Arial, "PingFang SC", sans-serif; color: #111; font-size: 10px; margin: 0; }
  .brand { text-align: center; margin-bottom: 8px; }
  .logo { font-size: 22px; font-weight: 800; letter-spacing: 5px; color: #2b8a8a; }
  .company { font-size: 13px; font-weight: 700; margin-top: 2px; }
  .title { text-align: center; font-size: 15px; font-weight: 700; letter-spacing: 2px; margin: 8px 0; text-decoration: underline; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  .meta td { padding: 3px 4px; font-size: 9.5px; }
  table.grid { width: 100%; border-collapse: collapse; }
  table.grid th, table.grid td { border: 1px solid #555; padding: 5px 4px; }
  table.grid th { background: #b4c6e7; font-size: 9.2px; text-align: center; }
  .c { text-align: center; }
  .l { text-align: left; }
  .r { text-align: right; }
  .bold { font-weight: 700; }
  .total td { background: #f2f5fa; font-weight: 700; }
</style>
</head>
<body>
  <div class="brand">
    ${
      logoAsset.dataUri
        ? `<div style="margin-bottom:4px;"><img src="${logoAsset.dataUri}" style="max-height:42px;max-width:210px;object-fit:contain;" /></div>`
        : ''
    }
    <div class="company">${escapeHtml(profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD')}</div>
    <div style="font-size:9px;color:#555">${escapeHtml(profile.factoryAddress || profile.operationAddress || '')}</div>
  </div>

  <div class="title">PACKING LIST</div>

  <table class="meta">
    <tr>
      <td style="width:55%"><b>TO / Consignee:</b> ${escapeHtml(client.name || '')}</td>
      <td><b>Packing List No.:</b> ${escapeHtml(plCode)}</td>
    </tr>
    <tr>
      <td><b>Address:</b> ${escapeHtml(client.address || '')} ${escapeHtml(client.country || '')}</td>
      <td><b>Ref PI No.:</b> ${escapeHtml(piCode)}</td>
    </tr>
    <tr>
      <td><b>Contact:</b> ${escapeHtml(client.phone || '')} / ${escapeHtml(client.email || '')}</td>
      <td><b>Date:</b> ${moment().format('YYYY/MM/DD')}</td>
    </tr>
    ${pi.shippingTrackingNo ? `<tr><td colspan="2"><b>Shipping / B/L / Tracking No.:</b> ${escapeHtml(pi.shippingTrackingNo)}</td></tr>` : ''}
  </table>

  <table class="grid">
    <thead>
      <tr>
        <th style="width:4%">No.</th>
        <th style="width:10%">Model</th>
        <th style="width:22%">Description of Goods</th>
        <th style="width:8%">QTY</th>
        <th style="width:8%">Packages</th>
        <th style="width:12%">PKGS Size (mm)</th>
        <th style="width:7%">N.W/Unit (KG)</th>
        <th style="width:7%">Total N.W (KG)</th>
        <th style="width:7%">G.W/Unit (KG)</th>
        <th style="width:7%">Total G.W (KG)</th>
        <th style="width:8%">Total CBM (m³)</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml}
      <tr class="total">
        <td colspan="3" class="r">TOTAL</td>
        <td class="c">${sumQty}</td>
        <td class="c">${sumQty} CTNS</td>
        <td></td>
        <td></td>
        <td class="c">${sumNw.toFixed(2)} KG</td>
        <td></td>
        <td class="c">${sumGw.toFixed(2)} KG</td>
        <td class="c">${sumCbm.toFixed(3)} m³</td>
      </tr>
    </tbody>
  </table>
</body>
</html>`;

  return htmlToPdfBuffer(html);
}

module.exports = {
  buildFulfillmentSummaryWorkbook,
  generateWorkOrderPdfBuffer,
  generatePackingListPdfBuffer,
};
