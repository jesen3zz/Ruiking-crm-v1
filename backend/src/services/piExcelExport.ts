const fs = require('fs');
const path = require('path');
const ExcelJS = require('exceljs');
const moment = require('moment');
const { getTradeProfile, resolveBankAccount, getBrandLogoFileInfo } = require('@/services/tradeProfileService');

/**
 * Exports a RUIKING-styled Customer-Edition Quotation / Proforma Invoice Excel (.xlsx).
 * Only exports left customer columns (A ~ O) with embedded product photos;
 * internal yellow columns (suppliers, RMB purchase cost) are automatically excluded unless includeInternal=true.
 */
export async function buildTradeDocumentWorkbook(
  doc: any,
  docType: 'QUOTATION' | 'PROFORMA INVOICE',
  includeInternal = false,
  options: { amountMode?: 'full' | 'deposit' } = {}
) {
  const profile = await getTradeProfile();
  const isPi = docType === 'PROFORMA INVOICE';
  const isDepositOnly = isPi && options.amountMode === 'deposit';
  const depositPercent = Number(doc.depositPercent ?? 30);
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(
    isDepositOnly ? `PI Deposit (${depositPercent}%)` : isPi ? 'Proforma Invoice' : 'Quotation'
  );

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

  // Row 1-2: Real Company Logo (A1:C2) + Company Name & Address (D1:O2)
  const logoAsset = getBrandLogoFileInfo(profile);
  ws.getRow(1).height = 30;
  ws.getRow(2).height = 30;

  if (logoAsset.filePath && logoAsset.extension) {
    ws.mergeCells('A1:C2');
    const logoId = wb.addImage({ filename: logoAsset.filePath, extension: logoAsset.extension });
    ws.addImage(logoId, {
      tl: { col: 0.15, row: 0.15 },
      ext: { width: 196, height: 48 },
    });
    ws.mergeCells('D1:O1');
    ws.getCell('D1').value = profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD';
    ws.getCell('D1').font = { name: 'Arial', size: 15, bold: true, color: { argb: 'FF148F8A' } };
    ws.getCell('D1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('D2:O2');
    ws.getCell('D2').value = `${profile.operationAddress || ''}\n${profile.factoryAddress || ''}`;
    ws.getCell('D2').font = { name: 'Arial', size: 9, color: { argb: 'FF444444' } };
    ws.getCell('D2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  } else {
    ws.mergeCells('A1:O1');
    ws.getCell('A1').value = profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD';
    ws.getCell('A1').font = { name: 'Arial', size: 16, bold: true, color: { argb: 'FF148F8A' } };
    ws.getCell('A1').alignment = { horizontal: 'center', vertical: 'middle' };

    ws.mergeCells('A2:O2');
    ws.getCell('A2').value = `${profile.operationAddress || ''}\n${profile.factoryAddress || ''}`;
    ws.getCell('A2').font = { name: 'Arial', size: 9, color: { argb: 'FF444444' } };
    ws.getCell('A2').alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
  }

  // Rows 3-6: Party & Document Info
  const docNo =
    docType === 'PROFORMA INVOICE'
      ? doc.piCode || `PI-${doc.year}-${String(doc.number).padStart(4, '0')}`
      : doc.quoteCode || `QT-${doc.year}-${String(doc.number).padStart(4, '0')}`;

  const infoRows: Array<[string, string, string]> = [
    [`TO: ${client.name || ''}`, `From: ${doc.fromName || createdBy.name || ''}`, `${docType === 'PROFORMA INVOICE' ? 'PI No.' : 'Quote No.'}: ${docNo}`],
    [`Company Name: ${client.name || ''}`, `Company Name: ${profile.companyNameEn || 'RUIKING TECHNOLOGY (GUANGZHOU) CO., LTD'}`, `Client Code: ${doc.clientCode || ''}`],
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
  ws.getCell('A8').value = isDepositOnly
    ? `Proforma Invoice — Deposit (${depositPercent}%)`
    : isPi
    ? 'Proforma Invoice'
    : 'Quotation';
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
      const currCode = String(doc.currency || 'USD').toUpperCase();
      const excelSymMap: Record<string, string> = {
        USD: '$',
        CNY: '¥',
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
      const excelSym = excelSymMap[currCode] || `${currCode} `;
      if (cIdx === 12 || cIdx === 14 || cIdx === 21) {
        cell.numFmt = `"${excelSym}"#,##0.00`;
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
  const currCode = String(doc.currency || 'USD').toUpperCase();
  const excelSymMap: Record<string, string> = {
    USD: '$',
    CNY: '¥',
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
  const totalSym = excelSymMap[currCode] || `${currCode} `;

  const totalRowNum = 11 + items.length;
  ws.getRow(totalRowNum).height = 24;
  ws.mergeCells(`A${totalRowNum}:J${totalRowNum}`);
  ws.getCell(`A${totalRowNum}`).value = isDepositOnly ? 'ORDER TOTAL (FOR REFERENCE)' : 'TOTAL';
  ws.getCell(`A${totalRowNum}`).alignment = { horizontal: 'right', vertical: 'middle' };
  ws.getCell(`K${totalRowNum}`).value = Number(sumCbm.toFixed(2));
  ws.getCell(`L${totalRowNum}`).value = Number(sumGw.toFixed(2));
  ws.getCell(`O${totalRowNum}`).value = Number(sumUsd.toFixed(2));
  ws.getCell(`O${totalRowNum}`).numFmt = `"${totalSym}"#,##0.00`;

  for (let c = 1; c <= (includeInternal ? 22 : 15); c++) {
    const cell = ws.getCell(totalRowNum, c);
    cell.font = { name: 'Arial', size: 10, bold: true };
    cell.border = thinBorder;
    if (c > 10) cell.alignment = { horizontal: 'center', vertical: 'middle' };
  }

  let nextSectionRow = totalRowNum + 2;
  if (isPi) {
    const depositAmount = Number(((sumUsd * depositPercent) / 100).toFixed(2));
    const balanceAmount = Math.max(0, Number((sumUsd - depositAmount).toFixed(2)));
    const payRowNum = totalRowNum + 1;
    ws.getRow(payRowNum).height = 24;
    ws.mergeCells(`A${payRowNum}:N${payRowNum}`);
    ws.getCell(`A${payRowNum}`).value = isDepositOnly
      ? `DEPOSIT PAYABLE NOW (${depositPercent}% T/T ADVANCE)`
      : `Deposit (${depositPercent}%): ${totalSym}${depositAmount.toFixed(2)}  |  Balance (${100 - depositPercent}%): ${totalSym}${balanceAmount.toFixed(2)}`;
    ws.getCell(`A${payRowNum}`).alignment = { horizontal: 'right', vertical: 'middle' };
    ws.getCell(`O${payRowNum}`).value = isDepositOnly ? depositAmount : Number(sumUsd.toFixed(2));
    ws.getCell(`O${payRowNum}`).numFmt = `"${totalSym}"#,##0.00`;
    for (let c = 1; c <= 15; c++) {
      const cell = ws.getCell(payRowNum, c);
      cell.font = {
        name: 'Arial',
        size: 10,
        bold: true,
        color: isDepositOnly ? { argb: 'FFAD6800' } : { argb: 'FF1F6E6E' },
      };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: isDepositOnly ? 'FFFFFBE6' : 'FFF2F5FA' },
      };
      cell.border = thinBorder;
      if (c === 15) cell.alignment = { horizontal: 'center', vertical: 'middle' };
    }
    nextSectionRow = payRowNum + 2;
  }

  const bank =
    doc.bankAccountSnapshot && (doc.bankAccountSnapshot.bankName || doc.bankAccountSnapshot.accountNo)
      ? doc.bankAccountSnapshot
      : resolveBankAccount(profile, doc.bankAccountId, doc.currency);

  if (bank && (bank.bankName || bank.accountNo)) {
    const startRow = nextSectionRow;
    const bankLines = [
      `Remittance Bank Details (${bank.currency || doc.currency || 'USD'}${bank.label ? ` - ${bank.label}` : ''}):`,
      `Beneficiary: ${bank.beneficiary || profile.companyNameEn || ''}`,
      `Bank Name: ${bank.bankName || ''}${bank.swiftCode ? `  |  SWIFT: ${bank.swiftCode}` : ''}`,
      bank.accountNo ? `Account No.: ${bank.accountNo}` : '',
      bank.bankAddress ? `Bank Address: ${bank.bankAddress}` : '',
      bank.notes ? `Note: ${bank.notes}` : '',
    ].filter(Boolean);

    bankLines.forEach((line, idx) => {
      const rNum = startRow + idx;
      ws.mergeCells(`A${rNum}:O${rNum}`);
      ws.getCell(`A${rNum}`).value = line;
      ws.getCell(`A${rNum}`).font = { name: 'Arial', size: 9, bold: idx === 0 };
      ws.getRow(rNum).height = 17;
    });
  }

  return wb;
}

module.exports = { buildTradeDocumentWorkbook };
