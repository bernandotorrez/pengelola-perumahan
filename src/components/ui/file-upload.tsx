import { Camera, CircleAlert, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from './button';

export interface FileUploadProps {
  id?: string;
  accept: string[];
  maxBytes: number;
  maxFiles: number;
  value?: File[];
  onChange: (files: File[]) => void;
  capture?: boolean;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  return `${Math.round(bytes / 1024)} KB`;
}

function isFileAccepted(file: File, accept: string[]): boolean {
  if (accept.length === 0) return true;
  const ext = `.${file.name.split('.').pop()?.toLowerCase() ?? ''}`;
  return accept.some((rule) => {
    const r = rule.toLowerCase();
    if (r.endsWith('/*')) {
      return file.type.startsWith(r.slice(0, -1));
    }
    if (r.startsWith('.')) {
      return ext === r;
    }
    return file.type.toLowerCase() === r;
  });
}

export function FileUpload({
  id,
  accept,
  maxBytes,
  maxFiles,
  value = [],
  onChange,
  capture = false,
}: FileUploadProps) {
  const { t } = useTranslation();
  const inputRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const dropzoneRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);

  const acceptAttr = accept.join(',');

  const handleIncoming = useCallback(
    (list: FileList | null) => {
      if (!list || list.length === 0) return;
      setError(null);

      const incoming = Array.from(list);
      if (value.length + incoming.length > maxFiles) {
        setError(t('common.max_files_exceeded', { max: maxFiles }));
        return;
      }

      for (const file of incoming) {
        if (!isFileAccepted(file, accept)) {
          setError(t('common.file_type_invalid', { types: accept.join(', ') }));
          return;
        }
        if (file.size > maxBytes) {
          setError(
            t('common.file_too_large', {
              size: formatBytes(file.size),
              max: formatBytes(maxBytes),
            }),
          );
          return;
        }
      }

      onChange([...value, ...incoming]);
    },
    [accept, maxBytes, maxFiles, onChange, t, value],
  );

  useEffect(() => {
    const el = dropzoneRef.current;
    if (!el) return;
    const onDragOver = (e: DragEvent) => {
      e.preventDefault();
      setDragging(true);
    };
    const onDragLeave = () => setDragging(false);
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setDragging(false);
      handleIncoming(e.dataTransfer?.files ?? null);
    };
    el.addEventListener('dragover', onDragOver);
    el.addEventListener('dragleave', onDragLeave);
    el.addEventListener('drop', onDrop);
    return () => {
      el.removeEventListener('dragover', onDragOver);
      el.removeEventListener('dragleave', onDragLeave);
      el.removeEventListener('drop', onDrop);
    };
  }, [handleIncoming]);

  return (
    <div className="space-y-3">
      <div
        ref={dropzoneRef}
        className={`flex flex-col items-center justify-center gap-3 rounded-[14px] border-2 border-dashed p-4 text-center ${
          dragging ? 'border-action bg-action-soft' : 'border-border-control bg-surface-subtle'
        }`}
      >
        <p className="text-sm text-text-muted">{t('common.drop_or_choose')}</p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => inputRef.current?.click()}
          >
            <Upload className="h-4 w-4" aria-hidden="true" />
            {t('common.choose_file')}
          </Button>
          {capture ? (
            <Button
              type="button"
              variant="secondary"
              onClick={() => cameraRef.current?.click()}
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              {t('common.take_photo')}
            </Button>
          ) : null}
        </div>
        <input
          ref={inputRef}
          id={id}
          type="file"
          accept={acceptAttr}
          multiple={maxFiles > 1}
          tabIndex={-1}
          aria-label={t('common.choose_file')}
          className="sr-only"
          onChange={(e) => {
            handleIncoming(e.target.files);
            e.target.value = '';
          }}
        />
        {capture ? (
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            tabIndex={-1}
            aria-label={t('common.take_photo')}
            className="sr-only"
            onChange={(e) => {
              handleIncoming(e.target.files);
              e.target.value = '';
            }}
          />
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="flex items-start gap-1.5 text-sm font-medium text-danger-text">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </p>
      ) : null}

      {value.length > 0 ? (
        <ul className="space-y-2">
          {value.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${index}`}
              className="flex items-center justify-between gap-3 rounded-[10px] border border-divider bg-surface px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-text">{file.name}</p>
                <p className="text-xs text-text-muted">{formatBytes(file.size)}</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label={`Hapus ${file.name}`}
                onClick={() => onChange(value.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4 text-danger-text" aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
