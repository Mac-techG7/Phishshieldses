export interface ParsedStaffRow {
  email: string;
  fullName: string | null;
  department: string;
}

export interface InvalidStaffRow {
  line: number;
  raw: string;
  reason: string;
}

export interface StaffImportParseResult {
  valid: ParsedStaffRow[];
  duplicates: string[];
  invalid: InvalidStaffRow[];
  truncated: boolean;
  maxBatchSize: number;
}

export const MAX_STAFF_IMPORT_BATCH = 500;

const EMAIL_RE = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/i;

export function cleanSafeText(value: string | null | undefined, maxLen = 80): string {
  const trimmed = (value ?? '').replace(/[\r\n\t]+/g, ' ').trim();
  // Strip leading spreadsheet formula triggers from imported names/departments
  const safe = trimmed.replace(/^[=+\-@]+/, '').trim();
  return safe.slice(0, maxLen);
}

export function normalizeEmail(value: string | null | undefined): string {
  return (value ?? '').trim().replace(/^["'<]+|["'>]+$/g, '').toLowerCase();
}

export function isValidEmailAddress(email: string): boolean {
  if (!email || email.length > 254) return false;
  if (email.includes('..')) return false;
  return EMAIL_RE.test(email);
}

export function parseCsvLine(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"') {
        if (line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',' || ch === ';') {
      fields.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  fields.push(current.trim());
  return fields;
}

export function parseSingleStaffEntry(input: {
  email: string;
  fullName?: string | null;
  department?: string | null;
}): StaffImportParseResult {
  const email = normalizeEmail(input.email);
  const dept = cleanSafeText(input.department, 60) || 'General';
  const name = cleanSafeText(input.fullName, 80) || null;

  if (!isValidEmailAddress(email)) {
    return {
      valid: [],
      duplicates: [],
      invalid: [{ line: 1, raw: input.email.trim(), reason: 'Not a valid email address' }],
      truncated: false,
      maxBatchSize: MAX_STAFF_IMPORT_BATCH,
    };
  }

  return {
    valid: [{ email, fullName: name, department: dept }],
    duplicates: [],
    invalid: [],
    truncated: false,
    maxBatchSize: MAX_STAFF_IMPORT_BATCH,
  };
}

/**
 * Supports:
 * - One email per line: ada@company.com
 * - Name <ada@company.com>
 * - Name, ada@company.com, Finance
 * - Comma / semicolon separated lists on one line: a@co.com, b@co.com
 */
export function parseBulkPasteStaff(
  rawText: string,
  defaultDepartment = 'General'
): StaffImportParseResult {
  const fallbackDept = cleanSafeText(defaultDepartment, 60) || 'General';
  const lines = rawText.replace(/\r\n?/g, '\n').split('\n');

  const seen = new Set<string>();
  const valid: ParsedStaffRow[] = [];
  const duplicates: string[] = [];
  const invalid: InvalidStaffRow[] = [];
  let truncated = false;

  const pushEntry = (lineNum: number, emailRaw: string, nameRaw?: string, deptRaw?: string, rawDisplay?: string) => {
    const email = normalizeEmail(emailRaw);
    if (!email) return;
    if (!isValidEmailAddress(email)) {
      invalid.push({ line: lineNum, raw: (rawDisplay ?? emailRaw).slice(0, 120), reason: 'Invalid email format' });
      return;
    }
    if (seen.has(email)) {
      duplicates.push(email);
      return;
    }
    if (valid.length >= MAX_STAFF_IMPORT_BATCH) {
      truncated = true;
      return;
    }
    seen.add(email);
    valid.push({
      email,
      fullName: cleanSafeText(nameRaw, 80) || null,
      department: cleanSafeText(deptRaw, 60) || fallbackDept,
    });
  };

  for (let i = 0; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const trimmed = lines[i].trim();
    if (!trimmed) continue;

    // Angle bracket pattern: "Ada Okafor <ada@company.com>"
    const angleMatch = trimmed.match(/^(.+?)\s*<([^<>]+)>(?:\s*[,;]\s*(.+))?$/);
    if (angleMatch) {
      pushEntry(lineNum, angleMatch[2], angleMatch[1], angleMatch[3], trimmed);
      continue;
    }

    const parts = parseCsvLine(trimmed).filter((p) => p.length > 0);
    if (parts.length === 0) continue;

    // Header line skip if pasted from a spreadsheet
    if (
      i === 0 &&
      parts.some((p) => /^e-?mail$/i.test(p)) &&
      !parts.some((p) => isValidEmailAddress(normalizeEmail(p)))
    ) {
      continue;
    }

    // Multiple emails on the same line: a@co.com, b@co.com, c@co.com
    const emailIndices = parts
      .map((p, idx) => (isValidEmailAddress(normalizeEmail(p)) ? idx : -1))
      .filter((idx) => idx >= 0);

    if (emailIndices.length > 1) {
      for (const p of parts) {
        pushEntry(lineNum, p, undefined, undefined, p);
      }
      continue;
    }

    if (emailIndices.length === 1) {
      const eIdx = emailIndices[0];
      const email = parts[eIdx];
      let name = '';
      let dept = '';
      if (eIdx === 0) {
        name = parts[1] ?? '';
        dept = parts[2] ?? '';
      } else if (eIdx === 1) {
        name = parts[0] ?? '';
        dept = parts[2] ?? '';
      } else {
        name = parts[0] ?? '';
        dept = parts[1] ?? '';
      }
      pushEntry(lineNum, email, name, dept, trimmed);
      continue;
    }

    invalid.push({ line: lineNum, raw: trimmed.slice(0, 120), reason: 'No valid email found on line' });
  }

  return { valid, duplicates, invalid, truncated, maxBatchSize: MAX_STAFF_IMPORT_BATCH };
}

export function parseCsvStaff(
  csvText: string,
  defaultDepartment = 'General'
): StaffImportParseResult {
  const fallbackDept = cleanSafeText(defaultDepartment, 60) || 'General';
  const cleanedText = csvText.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const lines = cleanedText.split('\n').filter((l) => l.trim().length > 0);

  if (lines.length === 0) {
    return { valid: [], duplicates: [], invalid: [], truncated: false, maxBatchSize: MAX_STAFF_IMPORT_BATCH };
  }

  const firstRow = parseCsvLine(lines[0]).map((c) => c.trim().toLowerCase());
  const looksLikeHeader =
    firstRow.some((c) => /^(e-?mail|email[_\s]?address|work[_\s]?email)$/.test(c)) &&
    !firstRow.some((c) => isValidEmailAddress(normalizeEmail(c)));

  if (!looksLikeHeader) {
    return parseBulkPasteStaff(cleanedText, fallbackDept);
  }

  const emailCol = firstRow.findIndex((c) => /^(e-?mail|email[_\s]?address|work[_\s]?email)$/.test(c));
  const nameCol = firstRow.findIndex((c) => /^(name|full[_\s]?name|staff[_\s]?name|worker|employee)$/.test(c));
  const deptCol = firstRow.findIndex((c) => /^(department|dept|team|unit|faculty)$/.test(c));

  const seen = new Set<string>();
  const valid: ParsedStaffRow[] = [];
  const duplicates: string[] = [];
  const invalid: InvalidStaffRow[] = [];
  let truncated = false;

  for (let i = 1; i < lines.length; i += 1) {
    const lineNum = i + 1;
    const cols = parseCsvLine(lines[i]);
    const rawEmail = cols[emailCol] ?? '';
    const email = normalizeEmail(rawEmail);

    if (!isValidEmailAddress(email)) {
      invalid.push({ line: lineNum, raw: lines[i].trim().slice(0, 120), reason: 'Invalid email address' });
      continue;
    }
    if (seen.has(email)) {
      duplicates.push(email);
      continue;
    }
    if (valid.length >= MAX_STAFF_IMPORT_BATCH) {
      truncated = true;
      continue;
    }
    seen.add(email);
    valid.push({
      email,
      fullName: nameCol >= 0 ? cleanSafeText(cols[nameCol], 80) || null : null,
      department: deptCol >= 0 ? cleanSafeText(cols[deptCol], 60) || fallbackDept : fallbackDept,
    });
  }

  return { valid, duplicates, invalid, truncated, maxBatchSize: MAX_STAFF_IMPORT_BATCH };
}

export function normalizeActivationCode(input: string): string {
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

export function maskActivationCode(rawCode: string): string {
  const clean = normalizeActivationCode(rawCode);
  const parts = clean.split('-');
  if (parts.length >= 4) {
    return `${parts[0]}-${parts[1]}-••••-${parts[parts.length - 1]}`;
  }
  if (clean.length <= 4) return '••••';
  return `••••-${clean.slice(-4)}`;
}

export function buildSampleStaffCsv(): string {
  return [
    'name,email,department',
    'Adaeze Okafor,adaeze.okafor@yourcompany.com,Finance',
    'Chinedu Bello,chinedu.bello@yourcompany.com,Operations',
    'Amina Yusuf,amina.yusuf@yourcompany.com,Human Resources',
  ].join('\n');
}
