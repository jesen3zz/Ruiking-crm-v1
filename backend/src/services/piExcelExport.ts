const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const moment = require('moment');
const { getTradeProfile } = require('@/services/tradeProfileService');

/**
 * Exports a RUIKING-styled Customer-Edition Quotation / Proforma Invoice Excel (.xlsx).
 * Only exports left customer columns (A ~ O) with embedded product photos;
 * internal yellow columns (suppliers, RMB purchase cost) are automatically excluded unless includeInternal=true.
 */
export async function buildTradeDocumentWorkbook(
  doc: any,
  docType: 'QUOTATION' | 'PROFORMA INVOICE',
  includeInternal = false
) {
  const profile = await getTradeProfile();
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(docType === 'PROFORMA INVOICE' ? 'Proforma Invoice' : 'Quotation');

  const client = typeof doc.client === 'object' && doc.client ? doc.client : {};
  const createdBy = typeof doc.createdBy === 'object' && doc.createdBy ? doc.createdBy : {};

  // Column widths (A ~ O = Customer zone; P ~ V = Internal yellow zone if requested)
  const colWidths = [
    5, // A No.
    16, // B Picture
    13, // C Model
    22, // D Description
    36, // E Specification
    7, // F L
    7, // G W
    7, // H H
    10, // I CBM/Unit
    10, // J G.W/Unit
    11, // K Total CBM
    11, // L Total G.W
    12, // M Unit Price
    8, // N QTY
    13, // O Total Price
  ];
  if (includeInternal) {
    colWidths.push(18, 22, 18, 14, 8, 14, 14);
  }
  colWidths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });

  // Row 1-2: Company Header
  ws.mergeCells('A1:O1');
  ws.getCell('A1').value = profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD';
  ws.getCell('A1').font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF1F6E6E' } };
  ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.mergeCells('A2:O2');
  ws.getCell('A2').value = `${profile.operationAddress || ''}\n${profile.factoryAddress || ''}`;
  ws.getCell('A2').font = { name: 'Arial', size: 9, color: { argb: 'FF444444' } };
  ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  ws.getRow(2).height = 28;

  // Rows 3-6: Party & Document Info
  const docNo =
    docType === 'PROFORMA INVOICE'
      ? doc.piCode || `PI-${doc.year}-${String(doc.number).padStart(4, '0')}`
      : doc.quoteCode || `QT-${doc.year}-${String(doc.number).padStart(4, '0')}`;

  const infoRows: Array<[string, string, string]> = [
    [`TO: ${client.name || ''}`, `From: ${doc.fromName || createdBy.name || ''}`, `${docType === 'PROFORMA INVOICE' ? 'PI No.' : 'Quote No.'}: ${docNo}`],
    [`Company Name: ${client.name || ''}`, `Company Name: RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD`, `Client Code: ${doc.clientCode || ''}`],
    [`Phone NO.: ${client.phone || ''}`, `Phone NO.: ${doc.fromPhone || ''}`, `Date: ${moment(doc.date || new Date()).format('YYYY/MM/DD')}`],
    [`Email: ${client.email || ''}`, `Email: ${doc.fromEmail || createdBy.email || ''}`, `Valid: ${doc.validDays || 15} days`],
  ];

  infoRows.forEach(([left, mid, right], i) => {
    const rNum = 3 + i;
    ws.mergeCells(`A${rNum}:D${rNum}`);
    ws.mergeCells(`E${rNum}:J${rNum}`);
    ws.mergeCells(`K${rNum}:O${rNum}`);
    ws.getCell(`A${rNum}`).value = left;
    ws.getCell(`E${rNum}`).value = mid;
    ws.getCell(`K${rNum}`).value = right;
    ['A', 'E', 'K'].forEach((c) => {
      ws.getCell(`${c}${rNum}`).font = { name: 'Arial', size: 9.5, bold: c === 'K' && i === 0 };
      ws.getCell(`${c}${rNum}`).alignment = { vertical: 'middle' };
    });
    ws.getRow(rNum).height = 18;
  });

  // Row 7: Trade Term
  ws.mergeCells('A7:O7');
  ws.getCell('A7').value = `Trade Term: ${doc.tradeTerm || 'EXW: RUIKING Facility, Guangzhou, China.'}`;
  ws.getCell('A7').font = { name: 'Arial', size: 9.5, bold: true };
  ws.getRow(7).height = 19;

  // Row 8: Title
  ws.mergeCells('A8:O8');
  ws.getCell('A8').value = docType === 'PROFORMA INVOICE' ? 'Proforma Invoice' : 'Quotation';
  ws.getCell('A8').font = { name: 'Arial', size: 13, bold: true, italic: true };
  ws.getCell('A8').alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(8).height = 24;

  // Rows 9-10: Two-row Table Header
  ws.mergeCells('A9:A10'); ws.getCell('A9').value = 'No.';
  ws.mergeCells('B9:B10'); ws.getCell('B9').value = 'Picture';
  ws.mergeCells('C9:C10'); ws.getCell('C9').value = 'Model';
  ws.mergeCells('D9:D10'); ws.getCell('D9').value = 'Description';
  ws.mergeCells('E9:E10'); ws.getCell('E9').value = 'Specification';
  ws.mergeCells('F9:H9'); ws.getCell('F9').value = 'PKGS/(mm)';
  ws.getCell('F10').value = 'L';
  ws.getCell('G10').value = 'W';
  ws.getCell('H10').value = 'H';
  ws.getCell('I9').value = 'CBM / Unit'; ws.getCell('I10').value = 'm³';
  ws.getCell('J9').value = 'G.W / Unit'; ws.getCell('J10').value = 'KGs';
  ws.getCell('K9').value = 'Total CBM'; ws.getCell('K10').value = 'm³';
  ws.getCell('L9').value = 'TOTAL G.W'; ws.getCell('L10').value = 'KGs';
  ws.getCell('M9').value = 'Unit Price'; ws.getCell('M10').value = doc.currency || 'USD';
  ws.getCell('N9').value = 'QTY'; ws.getCell('N10').value = 'Unit';
  ws.getCell('O9').value = 'Total Price'; ws.getCell('O10').value = doc.currency || 'USD';

  const thinBorder = {
    top: { style: 'thin' },
    left: { style: 'thin' },
    bottom: { style: 'thin' },
    right: { style: 'thin' },
  };

  for (let r = 9; r <= 10; r++) {
    ws.getRow(r).height = 18;
    for (let c = 1; c <= 15; c++) {
      const cell = ws.getCell(r, c);
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFB4C6E7' } };
      cell.font = { name: 'Arial', size: 9, bold: true };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = thinBorder;
    }
  }

  if (includeInternal) {
    ws.mergeCells('P9:Q9'); ws.getCell('P9').value = '产品分类';
    ws.getCell('P10').value = '大类';
    ws.getCell('Q10').value = '小类';
    ws.getCell('R9').value = '采购来源'; ws.getCell('R10').value = '供应商(或自营工厂)';
    ws.mergeCells('S9:S10'); ws.getCell('S9').value = '供应商型号';
    ws.mergeCells('T9:T10'); ws.getCell('T9').value = 'MOQ';
    ws.mergeCells('U9:U10'); ws.getCell('U9').value = '采购底价(RMB)';
    ws.mergeCells('V9:V10'); ws.getCell('V9').value = '参考售价(USD)';
    for (let r = 9; r <= 10; r++) {
      for (let c = 16; c <= 22; c++) {
        const cell = ws.getCell(r, c);
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFFFF00' } };
        cell.font = { name: 'Arial', size: 9, bold: true };
        cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
        cell.border = thinBorder;
      }
    }
  }

  // Data Rows
  let sumCbm = 0;
  let sumGw = 0;
  let sumUsd = 0;
  const items = doc.items || [];

  items.forEach((it: any, idx: number) => {
    const r = 11 + idx;
    const qty = Number(it.quantity || 1);
    const cbmUnit = Number(it.cbmPerUnit || 0);
    const gwUnit = Number(it.gwPerUnit || 0);
    const rowCbm = Number((cbmUnit * qty).toFixed(3));
    const rowGw = Number((gwUnit * qty).toFixed(2));
    const rowTotal = Number((Number(it.price || 0) * qty).toFixed(2));

    sumCbm += rowCbm;
    sumGw += rowGw;
    sumUsd += rowTotal;

    ws.getRow(r).height = 82;
    const values: any[] = [
      idx + 1,
      '', // Picture cell
      it.model || it.productSnapshot?.sku || '',
      it.itemName || '',
      it.specification || it.description || '',
      it.pkgL || '',
      it.pkgW || '',
      it.pkgH || '',
      cbmUnit,
      gwUnit,
      rowCbm,
      rowGw,
      Number(it.price || 0),
      qty,
      rowTotal,
    ];
    if (includeInternal) {
      values.push(
        it.categoryMajor || '',
        it.categoryMinor || '',
        it.supplierName || (it.supplyType === 'outsourced' ? '外购' : '自产'),
        it.supplierModel || '',
        it.moq || 1,
        Number(it.purchasePriceRmb || 0),
        Number(it.suggestedPriceUsd || it.price || 0)
      );
    }

    values.forEach((val, cIdx) => {
      const cell = ws.getCell(r, cIdx + 1);
      cell.value = val;
      cell.font = { name: 'Arial', size: 9 };
      cell.border = thinBorder;
      cell.alignment = {
        horizontal: cIdx === 4 ? 'left' : 'center',
        vertical: 'middle',
        wrapText: true,
      };
      if (cIdx === 12 || cIdx === 14 || cIdx === 21) {
        cell.numFmt = '$#,##0.00';
      } else if (cIdx === 8 || cIdx === 10) {
        cell.numFmt = '0.00';
      } else if (cIdx === 9 || cIdx === 11) {
        cell.numFmt = '0.00';
      }
    });

    // Embed local uploaded product image if present
    if (it.image && typeof it.image === 'string' && it.image.startsWith('/uploads/')) {
      const localPath = path.join(__dirname, '../public', it.image);
      if (fs.existsSync(localPath)) {
        const ext = path.extname(localPath).toLowerCase().replace('.', '');
        const imgExt = ext === 'jpg' ? 'jpeg' : ext;
        if (imgExt === 'png' || imgExt === 'jpeg' || imgExt === 'gif') {
          const imageId = wb.addImage({ filename: localPath, extension: imgExt });
          ws.addImage(imageId, {
            tl: { col: 1.1, row: r - 0.92 },
            ext: { width: 96, height: 96 },
          });
        }
      }
    }
  });

  // Total Row
  const totalRowNum = 11 + items.length;
  ws.getRow(totalRowNum).height = 24;
  ws.mergeCells(`A${totalRowNum}:J${totalRowNum}`);
  ws.getCell(`A${totalRowNum}`).value = 'TOTAL';
  ws.getCell(`A${totalRowNum}`).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(`K${totalRowNum}`).value = Number(sumCbm.toFixed(2));
  ws.getCell(`L${totalRowNum}`).value = Number(sumGw.toFixed(2));
  ws.getCell(`O${totalRowNum}`).value = Number(sumUsd.toFixed(2));
  ws.getCell(`O${totalRowNum}`).numFmt = '$#,##0.00';

  for (let c = 1; c <= (includeInternal ? 22 : 15); c++) {
    const cell = ws.getCell(totalRowNum, c);
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.border = thinBorder;
    if (c > 10) cell.alignment = { horizontal: 'center', vertical: 'middle' };
  }

  return wb;
}

module.exports = { buildTradeDocumentWorkbook };
