// Safe HTML sanitizer for Rich Text Editor output (preserves fonts, colors, sup, sub, images, lists)
export function sanitizeRichHtml(input: string): string {
  if (!input) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return input.replace(/<script[\s\S]*?<\/script>/gi, '');
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(input, 'text/html');

  const allowedTags = new Set([
    'B', 'STRONG', 'I', 'EM', 'U', 'S', 'STRIKE', 'SUB', 'SUP',
    'SPAN', 'FONT', 'P', 'DIV', 'BR', 'UL', 'OL', 'LI',
    'H1', 'H2', 'H3', 'H4', 'BLOCKQUOTE', 'CODE', 'PRE', 'IMG', 'HR',
  ]);

  const allowedAttrs = new Set(['style', 'color', 'face', 'size', 'src', 'alt', 'width', 'height', 'align']);

  function cleanNode(node: Node) {
    const children = Array.from(node.childNodes);
    for (const child of children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const el = child as HTMLElement;
        if (!allowedTags.has(el.tagName)) {
          if (el.tagName === 'SCRIPT' || el.tagName === 'STYLE' || el.tagName === 'IFRAME') {
            el.remove();
          } else {
            // Unwrap disallowed tags while keeping text children
            cleanNode(el);
            while (el.firstChild) {
              node.insertBefore(el.firstChild, el);
            }
            el.remove();
          }
          continue;
        }
        // Clean attributes
        for (const attr of Array.from(el.attributes)) {
          const name = attr.name.toLowerCase();
          if (!allowedAttrs.has(name) || name.startsWith('on')) {
            el.removeAttribute(attr.name);
            continue;
          }
          if (name === 'src') {
            const val = attr.value.trim();
            if (
              !val.startsWith('data:image/') &&
              !val.startsWith('/src/assets/') &&
              !val.startsWith('/api/proctor/evidence/') &&
              !val.startsWith('https://')
            ) {
              el.removeAttribute(attr.name);
            }
          }
          if (name === 'style') {
            const safeStyle = attr.value
              .replace(/expression\s*\(/gi, '')
              .replace(/javascript:/gi, '')
              .replace(/url\s*\(/gi, '');
            el.setAttribute('style', safeStyle);
          }
        }
        cleanNode(el);
      }
    }
  }

  cleanNode(doc.body);
  return doc.body.innerHTML;
}

export function stripHtmlToText(html: string): string {
  if (!html) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
}

export function compressImageFile(file: File, maxDim = 900, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export function generateSafeId(prefix = 'id'): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

export function slugifyTitle(title: string): string {
  const cleaned = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return cleaned || 'frostquiz-assessment';
}

export function sanitizeSlugId(raw: string | undefined | null, fallback: string, maxLen = 160): string {
  const cleaned = String(raw || '')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  if (cleaned.length >= 1) return cleaned;
  const fb = String(fallback || 'quiz')
    .replace(/[^a-zA-Z0-9_-]/g, '')
    .slice(0, maxLen);
  return fb || 'quiz';
}

export function sanitizeForFirestore<T>(value: T, insideArray = false): T {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') {
    return value;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as unknown as T;
  }
  if (value instanceof Date) {
    return value.toISOString() as unknown as T;
  }
  if (Array.isArray(value)) {
    const cleanedItems = value
      .filter((item) => item !== undefined && typeof item !== 'function' && typeof item !== 'symbol')
      .map((item) => sanitizeForFirestore(item, true));
    if (insideArray) {
      return { __fqNestedArray: cleanedItems } as unknown as T;
    }
    return cleanedItems as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined || typeof v === 'function' || typeof v === 'symbol') continue;
      out[k] = sanitizeForFirestore(v, false);
    }
    return out as T;
  }
  return null as unknown as T;
}

export function restoreFromFirestore<T>(value: T): T {
  if (value === null || value === undefined || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => restoreFromFirestore(item)) as unknown as T;
  }
  const obj = value as Record<string, unknown>;
  if (
    Object.keys(obj).length === 1 &&
    Array.isArray(obj.__fqNestedArray)
  ) {
    return obj.__fqNestedArray.map((item) => restoreFromFirestore(item)) as unknown as T;
  }
  // Leave Firestore Timestamp instances intact (they expose toDate)
  if (typeof (obj as { toDate?: unknown }).toDate === 'function') {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(obj)) {
    out[k] = restoreFromFirestore(v);
  }
  return out as T;
}

export function estimateJsonByteSize(value: unknown): number {
  try {
    const json = JSON.stringify(value);
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(json).length;
    }
    return json.length * 2;
  } catch {
    return 0;
  }
}

export async function sha256Hex(input: string): Promise<string> {
  const normalized = String(input || '');
  if (typeof crypto !== 'undefined' && crypto.subtle && typeof TextEncoder !== 'undefined') {
    const data = new TextEncoder().encode(normalized);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    const bytes = Array.from(new Uint8Array(hashBuffer));
    return bytes.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b) >>> 0;
  }
  return `${h1.toString(16).padStart(8, '0')}${h2.toString(16).padStart(8, '0')}`;
}

