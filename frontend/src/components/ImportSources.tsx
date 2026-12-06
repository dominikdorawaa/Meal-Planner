import { useRef, useState, type ChangeEvent, type ClipboardEvent } from 'react';
import { t } from '../i18n';
import { IMPORT_TEXT_MAX_LENGTH } from '../lib/recipeImport';
import { normalizedLink, sourceHost } from '../lib/recipeSource';
import { textContent, type ImportContent, type TextContent } from '../lib/sharedRecipe';
import { SheetSubmit } from './FormSheet';

const RECIPE_SIGNS = /\d|\n/;

interface ImportSourcesProps {
  layout: 'page' | 'sheet';
  text: string;
  disabled: boolean;
  busy?: boolean;
  onTextChange: (text: string) => void;
  onImport: (content: ImportContent) => void;
}

function linkWithText(text: string): { link: TextContent; whole: TextContent; preferred: TextContent['kind'] } | null {
  const link = textContent(text);
  if (link?.kind !== 'link' || normalizedLink(text)) return null;
  const whole = text.trim();
  const rest = whole.replace(link.url, '').trim();
  return { link, whole: { kind: 'text', text: whole }, preferred: RECIPE_SIGNS.test(rest) ? 'text' : 'link' };
}

function isOn(host: string, platform: string): boolean {
  return host === platform || host.endsWith(`.${platform}`);
}

function describeContent(content: TextContent): { icon: string; label: string; needsScreenshot?: boolean } {
  if (content.kind === 'text') return { icon: 'notes', label: t('recipeImport.kind.text') };
  const host = sourceHost(content.url) ?? '';
  if (isOn(host, 'instagram.com')) return { icon: 'info', label: t('recipeImport.kind.instagram'), needsScreenshot: true };
  if (isOn(host, 'tiktok.com')) return { icon: 'smart_display', label: t('recipeImport.kind.tiktok') };
  if (isOn(host, 'youtube.com') || host === 'youtu.be') return { icon: 'smart_display', label: t('recipeImport.kind.youtube') };
  return { icon: 'link', label: host };
}

function pickedFiles(event: ChangeEvent<HTMLInputElement>): File[] {
  const files = Array.from(event.target.files ?? []);
  event.target.value = '';
  return files;
}

export function ImportSources({ layout, text, disabled, busy = false, onTextChange, onImport }: ImportSourcesProps) {
  const cameraInput = useRef<HTMLInputElement>(null);
  const galleryInput = useRef<HTMLInputElement>(null);
  const pdfInput = useRef<HTMLInputElement>(null);
  const page = layout === 'page';
  const [chosenKind, setChosenKind] = useState<TextContent['kind'] | null>(null);
  const mixed = linkWithText(text);
  const kind = chosenKind ?? mixed?.preferred;
  const content = mixed ? (kind === 'text' ? mixed.whole : mixed.link) : textContent(text);
  const recognized = content && describeContent(content);

  const changeText = (value: string) => {
    setChosenKind(null);
    onTextChange(value);
  };

  const handlePhotos = (event: ChangeEvent<HTMLInputElement>) => {
    const photos = pickedFiles(event);
    if (photos.length > 0) onImport({ kind: 'photos', photos });
  };

  const handlePdf = (event: ChangeEvent<HTMLInputElement>) => {
    const [pdf] = pickedFiles(event);
    if (pdf) onImport({ kind: 'pdf', pdf });
  };

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const photos = Array.from(event.clipboardData.files).filter(file => file.type.startsWith('image/'));
    if (disabled || photos.length === 0 || event.clipboardData.getData('text/plain')) return;
    event.preventDefault();
    onImport({ kind: 'photos', photos });
  };

  const submit = () => {
    if (recognized?.needsScreenshot) galleryInput.current?.click();
    else if (content) onImport(content);
  };

  const tileClass = `${page ? 'h-[104px]' : 'h-[76px]'} rounded-[22px] bg-surface-container flex flex-col items-center justify-center gap-1 text-sm font-semibold text-on-surface active:scale-[0.98] transition-transform disabled:opacity-50 disabled:active:scale-100`;
  const fieldSize = page ? 'min-h-[120px] max-h-[45dvh]' : 'min-h-[76px] max-h-[30dvh]';
  const fieldText = text
    ? 'text-base leading-normal'
    : `font-headline font-bold tracking-tight leading-tight ${page ? 'text-[22px]' : 'text-[19px]'}`;

  return (
    <div className={`flex flex-col gap-2.5 ${page ? 'flex-1' : ''}`}>
      <div className={`rounded-[22px] bg-surface-container p-4 flex flex-col gap-2 focus-within:ring-2 focus-within:ring-primary/60 transition-shadow ${page ? 'min-h-[260px]' : ''}`}>
        <textarea
          value={text}
          maxLength={IMPORT_TEXT_MAX_LENGTH}
          readOnly={busy}
          onChange={event => changeText(event.target.value)}
          onPaste={handlePaste}
          aria-label={t('recipeImport.field')}
          placeholder={t('recipeImport.field')}
          className={`w-full flex-1 resize-none bg-transparent text-on-surface outline-hidden field-sizing-content wrap-anywhere placeholder:text-on-surface-variant ${fieldSize} ${fieldText}`}
        />
        {recognized && (
          <div className="min-h-11 -mr-2 -mb-2 flex items-center gap-2">
            <span aria-hidden="true" className="material-symbols-outlined text-[22px] text-primary">{recognized.icon}</span>
            <span role="status" className="flex-1 min-w-0 truncate text-sm font-semibold text-on-surface">{recognized.label}</span>
            <button
              type="button"
              disabled={busy}
              onClick={() => changeText('')}
              aria-label={t('recipeImport.clear')}
              className="w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-on-surface-variant active:scale-90 transition-transform"
            >
              <span aria-hidden="true" className="material-symbols-outlined text-[20px]">close</span>
            </button>
          </div>
        )}
        {mixed && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setChosenKind(kind === 'text' ? 'link' : 'text')}
            className="self-start h-11 -mb-2 text-sm font-bold text-primary active:opacity-60 transition-opacity"
          >
            {t(kind === 'text' ? 'recipeImport.useLink' : 'recipeImport.useText')}
          </button>
        )}
        {page && !recognized && <p className="text-sm leading-relaxed text-on-surface-variant">{t('recipeImport.hint')}</p>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button type="button" disabled={disabled} onClick={() => cameraInput.current?.click()} className={tileClass}>
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-[24px]">photo_camera</span>
          {t('recipeImport.camera')}
        </button>
        <button type="button" disabled={disabled} onClick={() => galleryInput.current?.click()} className={tileClass}>
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-[24px]">photo_library</span>
          {t('recipeImport.gallery')}
        </button>
        <button type="button" disabled={disabled} onClick={() => pdfInput.current?.click()} className={tileClass}>
          <span aria-hidden="true" className="material-symbols-outlined text-primary text-[24px]">picture_as_pdf</span>
          {t('recipeImport.pdf')}
        </button>
      </div>

      {recognized && (
        <div className={page ? 'mt-auto pt-2' : ''}>
          <SheetSubmit
            label={t(recognized.needsScreenshot ? 'recipeImport.pickScreenshot' : 'recipeImport.submit')}
            busy={busy}
            disabled={disabled}
            onClick={submit}
          />
        </div>
      )}

      <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="hidden" data-testid="recipe-import-camera" onChange={handlePhotos} />
      <input ref={galleryInput} type="file" accept="image/*" multiple className="hidden" data-testid="recipe-import-gallery" onChange={handlePhotos} />
      <input ref={pdfInput} type="file" accept="application/pdf,.pdf" className="hidden" data-testid="recipe-import-pdf" onChange={handlePdf} />
    </div>
  );
}
