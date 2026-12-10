import React, { useEffect, useRef } from 'react';
import {
  Bold,
  Italic,
  Underline,
  Strikethrough,
  Superscript,
  Subscript,
  List,
  ListOrdered,
  ImagePlus,
  Eraser,
} from 'lucide-react';
import { compressImageFile, sanitizeRichHtml } from '../utils/sanitize';

interface RichTextEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  compact?: boolean;
  label?: string;
}

const FONT_FAMILIES = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Georgia',
  'Times New Roman',
  'JetBrains Mono',
  'Arial',
];

const FONT_SIZES = [
  { label: 'Small', value: '2' },
  { label: 'Normal', value: '3' },
  { label: 'Medium', value: '4' },
  { label: 'Large', value: '5' },
  { label: 'X-Large', value: '6' },
];

export const RichTextEditor: React.FC<RichTextEditorProps> = ({
  value,
  onChange,
  placeholder = 'Type formatted content...',
  compact = false,
  label,
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isInternalChange = useRef(false);

  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    if (isInternalChange.current) {
      isInternalChange.current = false;
      return;
    }
    const clean = sanitizeRichHtml(value || '');
    if (el.innerHTML !== clean) {
      el.innerHTML = clean;
    }
  }, [value]);

  const emitChange = () => {
    if (!editorRef.current) return;
    isInternalChange.current = true;
    onChange(sanitizeRichHtml(editorRef.current.innerHTML));
  };

  const exec = (command: string, commandValue?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, commandValue);
    emitChange();
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 760, 0.78);
      editorRef.current?.focus();
      document.execCommand(
        'insertHTML',
        false,
        `<img src="${dataUrl}" alt="${file.name.replace(/"/g, '')}" style="max-width:100%;max-height:280px;border-radius:8px;margin:6px 0;" />`
      );
      emitChange();
    } catch (err) {
      console.error('Image insert failed:', err);
    } finally {
      e.target.value = '';
    }
  };

  const btnClass =
    'p-1.5 rounded text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700 hover:text-slate-900 dark:hover:text-white transition-colors';

  return (
    <div className="space-y-1.5">
      {label && (
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-400">
          {label}
        </label>
      )}
      <div className="border border-slate-200/80 dark:border-slate-700/70 rounded-xl bg-white/75 dark:bg-slate-900/65 backdrop-blur-md overflow-hidden focus-within:ring-2 focus-within:ring-sky-500/30 focus-within:border-sky-500 transition-colors">
        {/* Formatting Toolbar */}
        <div className="flex flex-wrap items-center gap-1 px-2.5 py-1.5 bg-slate-100/65 dark:bg-slate-800/55 border-b border-slate-200/70 dark:border-slate-700/60">
          <select
            aria-label="Font family"
            onChange={(e) => {
              if (e.target.value) exec('fontName', e.target.value);
            }}
            defaultValue=""
            className="h-7 px-1.5 text-xs bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none"
          >
            <option value="" disabled>
              Font
            </option>
            {FONT_FAMILIES.map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>

          {!compact && (
            <select
              aria-label="Font size"
              onChange={(e) => {
                if (e.target.value) exec('fontSize', e.target.value);
              }}
              defaultValue=""
              className="h-7 px-1.5 text-xs bg-white/85 dark:bg-slate-900/80 border border-slate-200/80 dark:border-slate-700/70 rounded-lg text-slate-700 dark:text-slate-200 focus:outline-none"
            >
              <option value="" disabled>
                Size
              </option>
              {FONT_SIZES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          )}

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          <button type="button" title="Bold" onMouseDown={(e) => { e.preventDefault(); exec('bold'); }} className={btnClass}>
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Italic" onMouseDown={(e) => { e.preventDefault(); exec('italic'); }} className={btnClass}>
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button type="button" title="Underline" onMouseDown={(e) => { e.preventDefault(); exec('underline'); }} className={btnClass}>
            <Underline className="w-3.5 h-3.5" />
          </button>
          {!compact && (
            <button type="button" title="Strikethrough" onMouseDown={(e) => { e.preventDefault(); exec('strikeThrough'); }} className={btnClass}>
              <Strikethrough className="w-3.5 h-3.5" />
            </button>
          )}

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          {/* Superscript & Subscript */}
          <button
            type="button"
            title="Superscript (x²)"
            onMouseDown={(e) => { e.preventDefault(); exec('superscript'); }}
            className={btnClass}
          >
            <Superscript className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            title="Subscript (H₂O)"
            onMouseDown={(e) => { e.preventDefault(); exec('subscript'); }}
            className={btnClass}
          >
            <Subscript className="w-3.5 h-3.5" />
          </button>

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          {/* Text Color & Highlight Color */}
          <label
            title="Text Color"
            className="inline-flex items-center gap-1 px-1.5 h-7 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer text-xs text-slate-600 dark:text-slate-300"
          >
            <span className="font-semibold underline decoration-2 decoration-sky-600">A</span>
            <input
              type="color"
              defaultValue="#0f172a"
              onChange={(e) => exec('foreColor', e.target.value)}
              className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
            />
          </label>

          {!compact && (
            <label
              title="Highlight Color"
              className="inline-flex items-center gap-1 px-1.5 h-7 rounded hover:bg-slate-200/70 dark:hover:bg-slate-700 cursor-pointer text-xs text-slate-600 dark:text-slate-300"
            >
              <span className="px-1 bg-amber-200 text-slate-900 rounded-xs text-[10px] font-semibold">H</span>
              <input
                type="color"
                defaultValue="#fef08a"
                onChange={(e) => exec('hiliteColor', e.target.value)}
                className="w-4 h-4 p-0 border-0 bg-transparent cursor-pointer"
              />
            </label>
          )}

          {!compact && (
            <>
              <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />
              <button type="button" title="Bullet List" onMouseDown={(e) => { e.preventDefault(); exec('insertUnorderedList'); }} className={btnClass}>
                <List className="w-3.5 h-3.5" />
              </button>
              <button type="button" title="Numbered List" onMouseDown={(e) => { e.preventDefault(); exec('insertOrderedList'); }} className={btnClass}>
                <ListOrdered className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          <div className="w-px h-4 bg-slate-200 dark:bg-slate-700 mx-0.5" />

          {/* Image Upload */}
          <button
            type="button"
            title="Upload & Insert Image"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-medium text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors"
          >
            <ImagePlus className="w-3.5 h-3.5" />
            <span>Image</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={handleImageUpload}
          />

          <button
            type="button"
            title="Clear Formatting"
            onMouseDown={(e) => { e.preventDefault(); exec('removeFormat'); }}
            className={`${btnClass} ml-auto`}
          >
            <Eraser className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Editable Surface */}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onBlur={emitChange}
          data-placeholder={placeholder}
          className={`fq-rich-content w-full px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none overflow-y-auto ${
            compact ? 'min-h-[44px] max-h-[140px]' : 'min-h-[96px] max-h-[320px]'
          }`}
        />
      </div>
    </div>
  );
};
