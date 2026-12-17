import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import { inflateRawSync } from 'node:zlib';
import { resolve } from 'node:path';
import type { ReportCell, ReportMatrix, ReportMatrixRow } from '@halora/api-client' with { 'resolution-mode': 'import' };
import { root } from '../../core/config';
import { AppError, assert } from '../../core/errors';

const fileError = (message: string): never => { throw new AppError(400, 'VALIDATION_ERROR', message, { file: [message] }); };
const formattedDate = (date: string) => date.split('-').reverse().join('/');
const generated = (date: string) => new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short' }).format(new Date(date));
const amount = (value: string) => BigInt(value).toLocaleString('vi-VN');
const numberCell = (value: string): string | number => value.replace('-', '').length <= 15 ? Number(value) : value;
const rowValues = (row: ReportMatrixRow, products: boolean): ExcelJS.CellValue[] => [row.key, row.id ?? '', row.code ?? '', row.name, ...[...row.values, row.total].flatMap(value => products ? [value.quantity!, numberCell(value.amount)] : [numberCell(value.amount)])];

/** Standard ZIP preflight with bounded inflation before ExcelJS parses untrusted XLSX XML. */
function validateArchive(buffer: Buffer): void {
  try {
    assert(buffer.length >= 22 && buffer.readUInt32LE(0) === 0x04034b50, 'VALIDATION_ERROR', 'Tệp không phải XLSX hợp lệ.', 400);
    let end = -1;
    for (let offset = buffer.length - 22; offset >= Math.max(0, buffer.length - 65557); offset--) if (buffer.readUInt32LE(offset) === 0x06054b50 && offset + 22 + buffer.readUInt16LE(offset + 20) === buffer.length) { end = offset; break; }
    if (end < 0) fileError('Không đọc được cấu trúc XLSX.');
    const count = buffer.readUInt16LE(end + 10), size = buffer.readUInt32LE(end + 12), start = buffer.readUInt32LE(end + 16);
    if (!count || count > 512 || start + size !== end || buffer.readUInt16LE(end + 4) || buffer.readUInt16LE(end + 6)) fileError('Cấu trúc tệp Excel không được hỗ trợ.');
    let position = start, inflated = 0;
    const names = new Set<string>();
    for (let index = 0; index < count; index++) {
      if (position + 46 > end || buffer.readUInt32LE(position) !== 0x02014b50) fileError('Danh mục XLSX bị hỏng.');
      const flags = buffer.readUInt16LE(position + 8), method = buffer.readUInt16LE(position + 10), compressedSize = buffer.readUInt32LE(position + 20), originalSize = buffer.readUInt32LE(position + 24), nameLength = buffer.readUInt16LE(position + 28), extra = buffer.readUInt16LE(position + 30), comment = buffer.readUInt16LE(position + 32), local = buffer.readUInt32LE(position + 42);
      const name = buffer.subarray(position + 46, position + 46 + nameLength).toString('utf8');
      if (names.has(name) || name.startsWith('/') || name.includes('..') || name.includes('\\') || flags & 1 || ![0, 8].includes(method) || /vbaProject|externalLinks|activeX|embeddings|connections\.xml/i.test(name)) fileError('Không nhận nội dung mã hóa, macro, liên kết ngoài hoặc tệp nhúng.');
      names.add(name);
      inflated += originalSize;
      if (inflated > 100 * 1024 * 1024 || originalSize > 100 * 1024 * 1024) fileError('Nội dung giải nén vượt giới hạn 100 MB.');
      if (local + 30 > start || buffer.readUInt32LE(local) !== 0x04034b50) fileError('Cấu trúc XLSX bị hỏng.');
      const dataStart = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
      if (dataStart + compressedSize > start) fileError('Dữ liệu XLSX bị hỏng.');
      const compressed = buffer.subarray(dataStart, dataStart + compressedSize);
      const data = method === 0 ? compressed : inflateRawSync(compressed, { maxOutputLength: Math.max(1, originalSize) });
      if (data.length !== originalSize) fileError('Dung lượng XLSX không khớp.');
      if ((name.endsWith('.xml') || name.endsWith('.rels')) && /<!DOCTYPE|<!ENTITY/i.test(data.toString('utf8'))) fileError('Không nhận khai báo thực thể XML trong file Excel.');
      if ((name.endsWith('.rels') && /TargetMode\s*=\s*["']External["']/i.test(data.toString('utf8'))) || (/Content_Types/.test(name) && /macroEnabled|vbaProject/i.test(data.toString('utf8')))) fileError('Không nhận liên kết ngoài hoặc macro.');
      position += 46 + nameLength + extra + comment;
    }
    if (position !== end || !names.has('xl/workbook.xml') || !names.has('[Content_Types].xml')) fileError('Thiếu nội dung workbook XLSX.');
  } catch (error) { if (error instanceof AppError) throw error; fileError('Tệp Excel hỏng hoặc vượt giới hạn đọc.'); }
}

export async function writeReportExcel(report: ReportMatrix): Promise<Buffer> {
  const { reportSourceLabels, validateReportSnapshot } = await import('@halora/api-client');
  validateReportSnapshot(report);
  const workbook = new ExcelJS.Workbook(); workbook.creator = 'Halora'; workbook.created = new Date(report.generatedAt);
  const info = workbook.addWorksheet('Thông tin');
  info.addRows([['HALORA - BÁO CÁO'], ['Báo cáo', report.title], ['Nguồn', reportSourceLabels[report.source]], ['Từ ngày', formattedDate(report.from)], ['Đến ngày', formattedDate(report.to)], ['Thời điểm xuất (giờ Việt Nam)', generated(report.generatedAt)], ['Đơn vị', 'VND'], ['Số dòng', report.rows.length], ['Ghi chú', 'Tổng thu theo giá gốc hóa đơn; tổng chi theo phiếu nhập ghi nhận; lợi nhuận = thu - chi.'], ['Số lớn', 'Khoản tiền trên 15 chữ số được giữ dạng văn bản để không mất độ chính xác.']]);
  info.columns = [{ width: 34 }, { width: 105 }]; info.getRow(1).font = { bold: true, size: 16 }; info.eachRow(row => { row.alignment = { vertical: 'top', wrapText: true }; }); info.getRow(9).height = 32;
  const sheet = workbook.addWorksheet('Báo cáo'), products = report.type === 'products';
  const labels = [...report.periods.map(p => p.label), 'Tổng cộng'];
  sheet.addRow(['key', 'id', 'Mã', report.type === 'summary' ? 'Chỉ tiêu' : 'Tên', ...labels.flatMap(label => products ? [label, ''] : [label])]);
  sheet.addRow(['', '', '', '', ...labels.flatMap(() => products ? ['Số lượng', 'Thành tiền (VND)'] : ['VND'])]);
  for (let col = 1; col <= 4; col++) sheet.mergeCells(1, col, 2, col);
  if (products) labels.forEach((_, index) => sheet.mergeCells(1, 5 + index * 2, 1, 6 + index * 2));
  sheet.getColumn(1).hidden = true; sheet.getColumn(2).hidden = true; sheet.getColumn(3).hidden = report.type === 'summary'; sheet.getColumn(3).width = 15; sheet.getColumn(4).width = 48;
  for (let col = 5; col <= sheet.columnCount; col++) { sheet.getColumn(col).width = 24; sheet.getColumn(col).numFmt = '#,##0;[Red]-#,##0'; }
  for (const row of report.rows) sheet.addRow(rowValues(row, products));
  if (report.totals) sheet.addRow(rowValues({ key: '__TOTAL__', id: null, code: null, name: 'Tổng cộng', ...report.totals }, products));
  sheet.views = [{ state: 'frozen', xSplit: 4, ySplit: 2 }];
  sheet.autoFilter = { from: { row: 2, column: 3 }, to: { row: 2, column: sheet.columnCount } };
  sheet.eachRow((row, index) => {
    row.alignment = { vertical: 'middle', wrapText: true };
    if (index <= 2 || report.totals && index === sheet.rowCount) { row.font = { bold: true, color: { argb: 'FF6F2943' } }; row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFCEEF3' } }; }
    row.height = index <= 2 ? 28 : Math.max(34, Math.ceil(String(row.getCell(4).value ?? '').length / 45) * 15 + 10);
  });
  const meta = workbook.addWorksheet('_halora'); meta.state = 'veryHidden';
  meta.addRows(Object.entries({ format: 'halora-report-matrix', version: '1', type: report.type, title: report.title, source: report.source, grain: report.grain, from: report.from, to: report.to, generatedAt: report.generatedAt, periods: JSON.stringify(report.periods), meta: JSON.stringify(report.meta) }));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function readReportExcel(buffer: Buffer, filename: string): Promise<ReportMatrix> {
  const { validateReportSnapshot, reportLimits } = await import('@halora/api-client');
  assert(buffer.length <= reportLimits.fileBytes, 'VALIDATION_ERROR', 'File Excel tối đa 10 MB.', 413);
  if (!/\.xlsx$/i.test(filename)) fileError('Chỉ nhận file .xlsx báo cáo Halora.');
  validateArchive(buffer);
  try {
    const workbook = new ExcelJS.Workbook(); await workbook.xlsx.load(buffer as never);
    if (workbook.worksheets.length !== 3 || !workbook.getWorksheet('Thông tin') || !workbook.getWorksheet('Báo cáo') || !workbook.getWorksheet('_halora')) fileError('Không đúng cấu trúc báo cáo Halora.');
    for (const sheet of workbook.worksheets) {
      if (sheet.rowCount > reportLimits.rows + 3 || sheet.columnCount > 40) fileError(`Trang ${sheet.name}: vượt giới hạn dòng/cột.`);
      sheet.eachRow((row, r) => row.eachCell((cell, col) => { if (cell.type === ExcelJS.ValueType.Formula || cell.type === ExcelJS.ValueType.Hyperlink || cell.value && typeof cell.value === 'object' && !(cell.value instanceof Date)) fileError(`Trang ${sheet.name}, dòng ${r}, cột ${col}: không nhận công thức/liên kết/nội dung đặc biệt.`); }));
    }
    const metadata: Record<string, string> = {};
    workbook.getWorksheet('_halora')!.eachRow(row => { const key = row.getCell(1).value, value = row.getCell(2).value; if (typeof key !== 'string' || typeof value !== 'string' || Object.hasOwn(metadata, key) || !['format','version','type','title','source','grain','from','to','generatedAt','periods','meta'].includes(key)) fileError('Metadata báo cáo không hợp lệ.'); metadata[key as string] = value as string; });
    if (metadata.format !== 'halora-report-matrix' || metadata.version !== '1' || Object.keys(metadata).length !== 11) fileError('Phiên bản file báo cáo không được hỗ trợ.');
    const report = { type: metadata.type, title: metadata.title, source: metadata.source, grain: metadata.grain, from: metadata.from, to: metadata.to, generatedAt: metadata.generatedAt, periods: JSON.parse(metadata.periods), meta: JSON.parse(metadata.meta), rows: [], totals: null } as ReportMatrix;
    if (!Array.isArray(report.periods) || !report.periods.length || report.periods.length > 12) fileError('Danh sách kỳ báo cáo không hợp lệ.');
    const products = report.type === 'products', sheet = workbook.getWorksheet('Báo cáo')!, width = 4 + (report.periods.length + 1) * (products ? 2 : 1);
    if (sheet.columnCount !== width || sheet.getCell(1, 3).value !== 'Mã' || sheet.getCell(1, 4).value !== (report.type === 'summary' ? 'Chỉ tiêu' : 'Tên')) fileError('Tiêu đề hoặc số cột không khớp.');
    [...report.periods.map(p => p.label), 'Tổng cộng'].forEach((label, index) => { const col = 5 + index * (products ? 2 : 1); if (sheet.getCell(1, col).value !== label || sheet.getCell(2, col).value !== (products ? 'Số lượng' : 'VND') || products && sheet.getCell(2, col + 1).value !== 'Thành tiền (VND)') fileError(`Cột ${col}: tiêu đề kỳ/đơn vị không khớp.`); });
    const integer = (row: number, col: number, money: boolean): string | number => {
      const value = sheet.getCell(row, col).value;
      if (money && typeof value === 'string' && /^-?(0|[1-9]\d{0,79})$/.test(value)) return value;
      if (typeof value !== 'number' || !Number.isSafeInteger(value) || money && String(Math.abs(value)).length > 15 || !money && value < 0) fileError(`Dòng ${row}, cột ${col}: số tiền/số lượng không hợp lệ hoặc mất độ chính xác.`);
      return money ? String(value) : value as number;
    };
    for (let r = 3; r <= sheet.rowCount; r++) {
      const key = sheet.getCell(r, 1).value, id = sheet.getCell(r, 2).value, code = sheet.getCell(r, 3).value, name = sheet.getCell(r, 4).value;
      if (typeof key !== 'string' || typeof name !== 'string' || id != null && typeof id !== 'string' || code != null && typeof code !== 'string') fileError(`Dòng ${r}: mã hoặc tên không hợp lệ.`);
      const values = Array.from({ length: report.periods.length + 1 }, (_, index): ReportCell => { const col = 5 + index * (products ? 2 : 1); return { amount: integer(r, col + (products ? 1 : 0), true) as string, ...(products ? { quantity: integer(r, col, false) as number } : {}) }; });
      const total = values.pop()!;
      if (key === '__TOTAL__') { if (r !== sheet.rowCount || report.type === 'summary' || id || code || name !== 'Tổng cộng') fileError(`Dòng ${r}: tổng cuối bảng không hợp lệ.`); report.totals = { values, total }; }
      else report.rows.push({ key: key as string, id: id ? id as string : null, code: code ? code as string : null, name: name as string, values, total });
    }
    return validateReportSnapshot(report);
  } catch (error) { if (error instanceof AppError) throw error; return fileError(error instanceof Error ? `Không đọc được báo cáo: ${error.message}` : 'Không đọc được báo cáo Excel.'); }
}

export async function writeReportPdf(report: ReportMatrix): Promise<Buffer> {
  const { reportSourceLabels, validateReportSnapshot } = await import('@halora/api-client');
  validateReportSnapshot(report);
  return new Promise((resolveBuffer, reject) => {
    const pdf = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 32, bufferPages: true });
    const chunks: Buffer[] = []; pdf.on('data', chunk => chunks.push(chunk)); pdf.on('end', () => resolveBuffer(Buffer.concat(chunks))); pdf.on('error', reject);
    pdf.registerFont('regular', resolve(root, 'backend/api/assets/fonts/NotoSans-Regular.ttf'));
    pdf.registerFont('bold', resolve(root, 'backend/api/assets/fonts/NotoSans-Regular.ttf'));
    const products = report.type === 'products', summary = report.type === 'summary', labelColumns = summary ? 1 : 2, perBand = products ? 2 : 4, width = pdf.page.width - 64;
    const headers = (indices: number[]) => [...(summary ? ['Chỉ tiêu'] : ['Mã', 'Tên']), ...indices.flatMap(index => products ? [`${report.periods[index].label}\nSố lượng`, `${report.periods[index].label}\nThành tiền`] : [report.periods[index].label]), ...(products ? ['Tổng SL', 'Tổng cộng'] : ['Tổng cộng'])];
    let widths: number[], titles: string[], y = 0, band = 0;
    const heading = () => {
      pdf.font('bold').fontSize(15).fillColor('#7b2945').text('HALORA - ' + report.title.toUpperCase(), 32, 28, { width });
      pdf.font('regular').fontSize(8).fillColor('#444444').text(`${reportSourceLabels[report.source]} | ${formattedDate(report.from)} - ${formattedDate(report.to)} | Đơn vị: VND`, 32, 54, { width });
      pdf.text(`Xuất lúc ${generated(report.generatedAt)} (giờ Việt Nam) | Phần kỳ ${band + 1}/${Math.ceil(report.periods.length / perBand)}`, 32, 68, { width }); y = 90;
    };
    const lineHeight = 11;
    const wrap = (text: string, space: number): string[] => {
      pdf.font('regular').fontSize(8);
      const lines: string[] = [];
      for (const paragraph of text.split('\n')) {
        let current = '';
        for (const character of paragraph) { if (current && pdf.widthOfString(current + character) > space) { lines.push(current); current = character; } else current += character; }
        lines.push(current);
      }
      return lines;
    };
    const draw = (lines: string[][], start: number, count: number, bold: boolean, background: boolean) => {
      const height = count * lineHeight + 12; let x = 32;
      widths.forEach((w, index) => {
        if (background) pdf.rect(x, y, w, height).fill('#fceef3');
        pdf.rect(x, y, w, height).strokeColor('#dfd2d7').lineWidth(0.5).stroke();
        pdf.font(bold ? 'bold' : 'regular').fontSize(8).fillColor('#242024');
        lines[index].slice(start, start + count).forEach((text, offset) => pdf.text(text, x + 5, y + 6 + offset * lineHeight, { width: w - 10, lineBreak: false, align: index >= labelColumns ? 'right' : 'left' })); x += w;
      }); y += height;
    };
    const tableHeader = () => { const lines = titles.map((value, index) => wrap(value, widths[index] - 10)); draw(lines, 0, Math.max(...lines.map(value => value.length)), true, true); };
    for (let start = 0; start < report.periods.length; start += perBand) {
      band = Math.floor(start / perBand); if (start) pdf.addPage();
      const indices = Array.from({ length: Math.min(perBand, report.periods.length - start) }, (_, i) => start + i);
      titles = headers(indices);
      const nameWidth = summary ? 180 : 210, codeWidth = summary ? 0 : 66, cellWidth = (width - nameWidth - codeWidth) / (titles.length - labelColumns);
      widths = [...(summary ? [nameWidth] : [codeWidth, nameWidth]), ...Array.from({ length: titles.length - labelColumns }, (_, index) => products ? index % 2 === 0 ? 50 : (width - nameWidth - codeWidth - (indices.length + 1) * 50) / (indices.length + 1) : cellWidth)];
      heading(); tableHeader();
      const rows = [...report.rows, ...(report.totals ? [{ key: '__TOTAL__', id: null, code: null, name: 'Tổng cộng', ...report.totals }] : [])];
      if (!rows.length) { pdf.font('regular').fontSize(10).text('Không có chứng từ phát sinh trong kỳ đã chọn.', 32, y + 16); }
      for (const row of rows) {
        const cells = [...(summary ? [row.name] : [row.code ?? '', row.name]), ...indices.flatMap(index => products ? [String(row.values[index].quantity), amount(row.values[index].amount)] : [amount(row.values[index].amount)]), ...(products ? [String(row.total.quantity), amount(row.total.amount)] : [amount(row.total.amount)])];
        const lines = cells.map((value, index) => wrap(value, widths[index] - 10)), maxLines = Math.max(...lines.map(value => value.length));
        let line = 0;
        while (line < maxLines) {
          let capacity = Math.floor((pdf.page.height - 48 - y - 12) / lineHeight);
          if (capacity < 1 || line === 0 && maxLines <= 30 && capacity < maxLines) { pdf.addPage(); heading(); tableHeader(); capacity = Math.floor((pdf.page.height - 48 - y - 12) / lineHeight); }
          const count = Math.min(capacity, maxLines - line);
          draw(lines, line, count, row.key === '__TOTAL__' || report.type === 'summary', row.key === '__TOTAL__'); line += count;
        }
      }
    }
    const pages = pdf.bufferedPageRange();
    for (let i = 0; i < pages.count; i++) {
      pdf.switchToPage(pages.start + i);
      const bottom = pdf.page.margins.bottom; pdf.page.margins.bottom = 0;
      pdf.font('regular').fontSize(8).fillColor('#666666').text(`Trang ${i + 1}/${pages.count}`, 32, pdf.page.height - 28, { width, align: 'right', lineBreak: false });
      pdf.page.margins.bottom = bottom;
    }
    assert(pdf.bufferedPageRange().count === pages.count, 'INTERNAL_ERROR', 'Lỗi phân trang báo cáo PDF.', 500);
    pdf.end();
  });
}
