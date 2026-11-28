export type ParsedCsv = {
  headers: string[];
  rows: Record<string, string>[];
  delimiter: "," | ";";
};

function detectDelimiter(headerLine: string): "," | ";" {
  let inQuotes = false;
  let commas = 0;
  let semicolons = 0;
  for (let i = 0; i < headerLine.length; i++) {
    const ch = headerLine[i];
    if (ch === '"') {
      if (inQuotes && headerLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (!inQuotes) {
      if (ch === ",") commas++;
      if (ch === ";") semicolons++;
    }
  }
  return semicolons > commas ? ";" : ",";
}

function parseCsvRecords(text: string, delimiter: "," | ";"): string[][] {
  const records: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") {
        i++;
      }
      row.push(field.trim());
      field = "";
      if (row.some((cell) => cell !== "")) {
        records.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  if (inQuotes) {
    throw new Error("Format CSV tidak valid: tanda kutip tidak ditutup.");
  }

  row.push(field.trim());
  if (row.some((cell) => cell !== "")) {
    records.push(row);
  }

  return records;
}

/**
 * Parse RFC-4180 CSV (supports UTF-8 BOM, comma or semicolon delimiter for Indonesian Excel).
 */
export function parseCsv(rawText: string): ParsedCsv {
  const cleaned = rawText.replace(/^\uFEFF/, "");
  const firstBreak = cleaned.search(/\r?\n/);
  const firstLine = firstBreak === -1 ? cleaned : cleaned.slice(0, firstBreak);
  const delimiter = detectDelimiter(firstLine);
  const records = parseCsvRecords(cleaned, delimiter);

  if (records.length === 0) {
    return { headers: [], rows: [], delimiter };
  }

  const headers = records[0].map((h) => h.trim());
  const rows: Record<string, string>[] = [];

  for (let i = 1; i < records.length; i++) {
    const cells = records[i];
    const obj: Record<string, string> = {};
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = (cells[c] ?? "").trim();
    }
    rows.push(obj);
  }

  return { headers, rows, delimiter };
}

function escapeCsvCell(value: string | number | boolean): string {
  const s = String(value);
  if (/[",\n\r;]/.test(s)) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function generateCsv(
  headers: readonly string[],
  rows: readonly (readonly (string | number | boolean)[])[]
): string {
  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}
