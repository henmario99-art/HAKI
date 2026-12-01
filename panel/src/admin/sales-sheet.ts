// Explicit extensions: the Node tests import this file.
import { weekDates, type AdminState, type Order } from "./model.ts";

/** One sale of the week, as a row of the weekly sheet. Amounts in cents. */
export interface SheetRow {
  channel: string;
  /** "Lunes 31". */
  pickupDay: string;
  customer: string;
  destination: string;
  /** "BATC-02"S" + SPL-01"L"". */
  order: string;
  value: number;
  shipping: number;
  toCollect: number;
  carrier: string;
  status: string;
  money: string;
}

const WEEKDAYS = ["Domingo", "Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado"];
const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

const dayParts = (iso: string) => {
  const date = new Date(`${iso}T12:00:00`);
  return { weekday: WEEKDAYS[date.getDay()], day: String(date.getDate()).padStart(2, "0"), month: MONTHS[date.getMonth()] };
};
/** "Lunes 31", the way the owner writes the day a customer picked up. */
export const pickupLabel = (iso: string) => {
  const { weekday, day } = dayParts(iso);
  return `${weekday} ${day}`;
};
/** "16 al 22 de noviembre" (or "31 de agosto al 5 de septiembre"). */
export function weekRangeLabel(days: string[]) {
  const a = dayParts(days[0]);
  const b = dayParts(days[6]);
  const first = Number(a.day);
  const last = Number(b.day);
  return a.month === b.month ? `${first} al ${last} de ${b.month}` : `${first} de ${a.month} al ${last} de ${b.month}`;
}

/** "BATC-02"S" + SPL-01"L" x2": code, size in quotes and the quantity when
 * there is more than one. */
const orderText = (order: Order) =>
  order.items.map((i) => `${i.code}"${i.size}"${i.quantity > 1 ? ` x${i.quantity}` : ""}`).join(" + ");

/** What the customer still has to pay when the package arrives: nothing once
 * it is in the till, nothing for C807 (the carrier collects it), nothing for a
 * cancelled sale. */
const toCollect = (order: Order) =>
  order.payment === "Pendiente" && order.status !== "No retirado" && order.carrier !== "C807" ? order.total : 0;

/** The sales of one week (by pickup day), oldest first, one row each. Archived
 * sales are left out. "No retirado" ones stay, marked as such. */
export function weekSheetRows(state: AdminState, date: string): SheetRow[] {
  const days = weekDates(date);
  return state.orders
    .filter((o) => !o.archived && days.includes(o.pickupDate))
    .sort((a, b) => a.pickupDate.localeCompare(b.pickupDate) || a.createdDate.localeCompare(b.createdDate) || a.number.localeCompare(b.number))
    .map((o) => ({
      channel: o.channel,
      pickupDay: pickupLabel(o.pickupDate),
      customer: o.customer,
      destination: o.destination,
      order: orderText(o),
      value: o.subtotal,
      shipping: o.shipping,
      toCollect: toCollect(o),
      carrier: o.carrier === "Pedidos Express" ? "Pedido Express" : o.carrier,
      status: o.status === "Entregado" ? "Retirado" : o.status === "No retirado" ? "No retirado" : "Pendiente",
      money: o.status === "No retirado" ? "No retiró" : o.payment === "En caja" ? "en caja" : "Pendiente",
    }));
}

// ---------- .xlsx writer (no dependencies) ----------
// A spreadsheet file is a zip of small XML files. Google Sheets, Excel and
// Numbers open it; the files are stored uncompressed, which is plenty here.

const escapeXml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

let crcTable: Uint32Array | undefined;
function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

/** A zip with every file stored as is. */
export function zipStore(files: { name: string; data: Uint8Array }[]): Uint8Array {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const DOS_TIME = 0;
  const DOS_DATE = ((2026 - 1980) << 9) | (1 << 5) | 1;
  for (const file of files) {
    const name = encoder.encode(file.name);
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // UTF-8 names
    local.setUint16(8, 0, true); // stored
    local.setUint16(10, DOS_TIME, true);
    local.setUint16(12, DOS_DATE, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, file.data.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, file.data);
    const entry = new DataView(new ArrayBuffer(46));
    entry.setUint32(0, 0x02014b50, true);
    entry.setUint16(4, 20, true);
    entry.setUint16(6, 20, true);
    entry.setUint16(8, 0x0800, true);
    entry.setUint16(10, 0, true);
    entry.setUint16(12, DOS_TIME, true);
    entry.setUint16(14, DOS_DATE, true);
    entry.setUint32(16, crc, true);
    entry.setUint32(20, file.data.length, true);
    entry.setUint32(24, file.data.length, true);
    entry.setUint16(28, name.length, true);
    entry.setUint32(42, offset, true);
    central.push(new Uint8Array(entry.buffer), name);
    offset += 30 + name.length + file.data.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

interface Look {
  bold?: boolean;
  /** Font color (RRGGBB). */
  ink?: string;
  /** Background (RRGGBB). */
  fill?: string;
  align?: "left" | "center" | "right";
  money?: boolean;
  border?: boolean;
}

/** Builds the styles part and hands out a style number for every look used. */
function styleBook() {
  const fonts = ['<font><sz val="10"/><name val="Arial"/></font>'];
  const fills = ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'];
  const xfs = ['<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>'];
  const index = new Map<string, number>();
  const fontId = (look: Look) => {
    const xml = `<font>${look.bold ? "<b/>" : ""}<sz val="10"/>${look.ink ? `<color rgb="FF${look.ink}"/>` : ""}<name val="Arial"/></font>`;
    const at = fonts.indexOf(xml);
    if (at >= 0) return at;
    fonts.push(xml);
    return fonts.length - 1;
  };
  const fillId = (look: Look) => {
    if (!look.fill) return 0;
    const xml = `<fill><patternFill patternType="solid"><fgColor rgb="FF${look.fill}"/><bgColor indexed="64"/></patternFill></fill>`;
    const at = fills.indexOf(xml);
    if (at >= 0) return at;
    fills.push(xml);
    return fills.length - 1;
  };
  const style = (look: Look) => {
    const key = JSON.stringify(look);
    const known = index.get(key);
    if (known !== undefined) return known;
    const align = `<alignment horizontal="${look.align ?? "left"}" vertical="center" wrapText="1"/>`;
    xfs.push(
      `<xf numFmtId="${look.money ? 164 : 0}" fontId="${fontId(look)}" fillId="${fillId(look)}" borderId="${look.border ? 1 : 0}" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">${align}</xf>`,
    );
    index.set(key, xfs.length - 1);
    return xfs.length - 1;
  };
  const xml = () =>
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;$&quot;#,##0.00"/></numFmts>` +
    `<fonts count="${fonts.length}">${fonts.join("")}</fonts>` +
    `<fills count="${fills.length}">${fills.join("")}</fills>` +
    `<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border>` +
    `<border><left style="thin"><color rgb="FFB7B7B7"/></left><right style="thin"><color rgb="FFB7B7B7"/></right><top style="thin"><color rgb="FFB7B7B7"/></top><bottom style="thin"><color rgb="FFB7B7B7"/></bottom><diagonal/></border></borders>` +
    `<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>` +
    `<cellXfs count="${xfs.length}">${xfs.join("")}</cellXfs>` +
    `<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  return { style, xml };
}

const CHANNEL_LOOK: Record<string, Look> = {
  WhatsApp: { bold: true, ink: "FFFFFF", fill: "2E7D32" },
  Instagram: { bold: true, ink: "FFFFFF", fill: "B3261E" },
  Messenger: { bold: true, ink: "FFFFFF", fill: "1565C0" },
};
const CARRIER_LOOK: Record<string, Look> = {
  "Pedido Express": { fill: "F4CCCC" },
  C807: { fill: "D9D2E9" },
  Delivery: { fill: "CFE2F3" },
  Otro: { fill: "EFEFEF" },
};
const STATUS_LOOK: Record<string, Look> = {
  Retirado: { fill: "D9EAD3" },
  Pendiente: { fill: "FCE5CD" },
  "No retirado": { fill: "F4CCCC" },
};
const MONEY_LOOK: Record<string, Look> = {
  "en caja": { fill: "D9EAD3" },
  Pendiente: { fill: "FCE5CD" },
  "No retiró": { fill: "F4CCCC" },
};

const COLUMNS = [
  { title: "Dia entregado a express", width: 16 },
  { title: "Dia que retiró el cliente", width: 17 },
  { title: "Cliente", width: 26 },
  { title: "Lugar y horario", width: 22 },
  { title: "Pedido", width: 34 },
  { title: "Valor", width: 11 },
  { title: "Envio", width: 11 },
  { title: "Total a cobrar", width: 14 },
  { title: "Encomienda", width: 16 },
  { title: "Estado", width: 14 },
  { title: "Dinero", width: 14 },
];
const letter = (i: number) => String.fromCharCode(65 + i);

/** Sheet-name text: at most 31 characters, none of : \ / ? * [ ]. */
const sheetName = (days: string[]) => {
  const a = dayParts(days[0]);
  const b = dayParts(days[6]);
  const short = (m: string) => m.slice(0, 3);
  return a.month === b.month
    ? `Semana ${a.day}-${b.day} ${short(b.month)}`
    : `Semana ${a.day} ${short(a.month)}-${b.day} ${short(b.month)}`;
};

/** The weekly sales sheet: the same columns and look as the owner's own
 * Google Sheet (a banner, two header rows, one row per sale from row 4). */
export function buildWeekXlsx(state: AdminState, date: string): { bytes: Uint8Array; name: string; rows: number } {
  const days = weekDates(date);
  const rows = weekSheetRows(state, date);
  const book = styleBook();
  const text = (ref: string, value: string, look: Look) =>
    `<c r="${ref}" s="${book.style(look)}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
  const amount = (ref: string, cents: number, look: Look) =>
    `<c r="${ref}" s="${book.style({ ...look, money: true, align: "right" })}"><v>${(cents / 100).toFixed(2)}</v></c>`;
  const empty = (ref: string, look: Look) => `<c r="${ref}" s="${book.style(look)}"/>`;

  const band: Look = { bold: true, fill: "F6B93B", align: "center", border: true };
  const head: Look = { bold: true, fill: "CFE2F3", align: "center", border: true };
  const cell: Look = { border: true };

  const xmlRows: string[] = [];
  // Row 1: the banner across every column.
  xmlRows.push(
    `<row r="1" ht="20" customHeight="1">${text("A1", `SEMANA ${weekRangeLabel(days).toUpperCase()}`, band)}${COLUMNS.slice(1)
      .map((_, i) => empty(`${letter(i + 1)}1`, band))
      .join("")}</row>`,
  );
  // Rows 2-3: titles. "Entrega" sits over "Encomienda"; the rest span both rows.
  xmlRows.push(
    `<row r="2" ht="18" customHeight="1">${COLUMNS.map((c, i) => (i === 8 ? text("I2", "Entrega", head) : text(`${letter(i)}2`, c.title, head))).join("")}</row>`,
  );
  xmlRows.push(
    `<row r="3" ht="18" customHeight="1">${COLUMNS.map((_, i) => (i === 8 ? text("I3", "Encomienda", head) : empty(`${letter(i)}3`, head))).join("")}</row>`,
  );
  rows.forEach((row, index) => {
    const r = index + 4;
    xmlRows.push(
      `<row r="${r}" ht="18" customHeight="1">` +
        text(`A${r}`, row.channel, { ...(CHANNEL_LOOK[row.channel] ?? {}), align: "center", border: true }) +
        text(`B${r}`, row.pickupDay, cell) +
        text(`C${r}`, row.customer, cell) +
        text(`D${r}`, row.destination, cell) +
        text(`E${r}`, row.order, cell) +
        amount(`F${r}`, row.value, cell) +
        amount(`G${r}`, row.shipping, cell) +
        amount(`H${r}`, row.toCollect, cell) +
        text(`I${r}`, row.carrier, { ...(CARRIER_LOOK[row.carrier] ?? {}), align: "center", border: true }) +
        text(`J${r}`, row.status, { ...(STATUS_LOOK[row.status] ?? {}), align: "center", border: true }) +
        text(`K${r}`, row.money, { ...(MONEY_LOOK[row.money] ?? {}), align: "center", border: true }) +
        `</row>`,
    );
  });
  const merges = ["A1:K1", ...COLUMNS.map((_, i) => (i === 8 ? "" : `${letter(i)}2:${letter(i)}3`)).filter(Boolean)];
  const sheet =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
    `<sheetViews><sheetView workbookViewId="0"><pane ySplit="3" topLeftCell="A4" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>` +
    `<sheetFormatPr defaultRowHeight="15"/>` +
    `<cols>${COLUMNS.map((c, i) => `<col min="${i + 1}" max="${i + 1}" width="${c.width}" customWidth="1"/>`).join("")}</cols>` +
    `<sheetData>${xmlRows.join("")}</sheetData>` +
    `<mergeCells count="${merges.length}">${merges.map((m) => `<mergeCell ref="${m}"/>`).join("")}</mergeCells>` +
    `</worksheet>`;

  const encoder = new TextEncoder();
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files = [
    {
      name: "[Content_Types].xml",
      data: `${header}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    },
    {
      name: "_rels/.rels",
      data: `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    },
    {
      name: "xl/workbook.xml",
      data: `${header}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(sheetName(days))}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      data: `${header}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    },
    { name: "xl/styles.xml", data: book.xml() },
    { name: "xl/worksheets/sheet1.xml", data: sheet },
  ].map((f) => ({ name: f.name, data: encoder.encode(f.data) }));
  return { bytes: zipStore(files), name: `haki-ventas-${days[0]}.xlsx`, rows: rows.length };
}
