'use client';

import { useCallback, useRef, useState } from 'react';

export type EvidenceFile = {
  id: string;
  name: string;
  type: string;
  size: number;
  url?: string;
};

export type EvidenceStepProps = {
  files: EvidenceFile[];
  onChange: (files: EvidenceFile[]) => void;
  onNext?: () => void;
  onBack?: () => void;
  maxFileSizeMb?: number;
};

const ACCEPTED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'];
const ACCEPTED_EXTENSIONS = ['.jpg', '.jpeg', '.png', '.webp', '.gif', '.pdf'];
const DEFAULT_MAX_FILE_SIZE_MB = 10;

function isAcceptedFile(file: File): boolean {
  if (ACCEPTED_MIME_TYPES.includes(file.type)) {
    return true;
  }
  const lowerName = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export default function EvidenceStep({
  files,
  onChange,
  onNext,
  onBack,
  maxFileSizeMb = DEFAULT_MAX_FILE_SIZE_MB,
}: EvidenceStepProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [isDragging, setIsDragging] = useState(false);

  const handleFiles = useCallback(
    (incoming: FileList | File[]) => {
      const nextErrors: string[] = [];
      const accepted: EvidenceFile[] = [];
      const maxBytes = maxFileSizeMb * 1024 * 1024;

      Array.from(incoming).forEach((file) => {
        if (!isAcceptedFile(file)) {
          nextErrors.push(`${file.name}: only photos (JPG, PNG, WEBP, GIF) and PDF files are allowed.`);
          return;
        }
        if (file.size > maxBytes) {
          nextErrors.push(`${file.name}: exceeds the ${maxFileSizeMb} MB size limit.`);
          return;
        }
        accepted.push({
          id: `${file.name}-${file.size}-${file.lastModified}`,
          name: file.name,
          type: file.type || 'application/octet-stream',
          size: file.size,
          url: typeof URL !== 'undefined' ? URL.createObjectURL(file) : undefined,
        });
      });

      setErrors(nextErrors);
      if (accepted.length > 0) {
        const existingIds = new Set(files.map((f) => f.id));
        const deduped = accepted.filter((f) => !existingIds.has(f.id));
        if (deduped.length > 0) {
          onChange([...files, ...deduped]);
        }
      }
    },
    [files, maxFileSizeMb, onChange],
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (event.target.files && event.target.files.length > 0) {
      handleFiles(event.target.files);
    }
    event.target.value = '';
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    if (event.dataTransfer.files && event.dataTransfer.files.length > 0) {
      handleFiles(event.dataTransfer.files);
    }
  };

  const handleRemove = (id: string) => {
    const target = files.find((f) => f.id === id);
    if (target?.url && typeof URL !== 'undefined') {
      URL.revokeObjectURL(target.url);
    }
    onChange(files.filter((f) => f.id !== id));
  };

  return (
    <section className="space-y-4">
      <header>
        <h2 className="text-lg font-semibold">Supporting documents</h2>
        <p className="text-sm text-gray-600">
          Upload photos or PDFs that support your claim (e.g. damage photos, receipts, police reports).
        </p>
      </header>

      <div
        role="button"
        tabIndex={0}
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            inputRef.current?.click();
          }
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`flex cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed p-6 text-center transition-colors ${
          isDragging ? 'border-blue-500 bg-blue-50' : 'border-gray-300 hover:border-gray-400'
        }`}
      >
        <p className="text-sm font-medium">Click to upload or drag and drop</p>
        <p className="text-xs text-gray-500">
          Photos (JPG, PNG, WEBP, GIF) or PDF, up to {maxFileSizeMb} MB each
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPTED_MIME_TYPES.join(',')}
          onChange={handleInputChange}
          className="hidden"
        />
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 rounded-md border border-red-300 bg-red-50 p-3 text-sm text-red-700">
          {errors.map((error, index) => (
            <li key={index}>{error}</li>
          ))}
        </ul>
      )}

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file) => (
            <li
              key={file.id}
              className="flex items-center justify-between rounded-md border border-gray-200 p-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">{file.name}</p>
                <p className="text-xs text-gray-500">
                  {file.type === 'application/pdf' ? 'PDF' : 'Image'} · {formatFileSize(file.size)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleRemove(file.id)}
                className="ml-4 text-sm text-red-600 hover:text-red-700"
                aria-label={`Remove ${file.name}`}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex justify-between pt-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium hover:bg-gray-50"
          >
            Back
          </button>
        )}
        {onNext && (
          <button
            type="button"
            onClick={onNext}
            className="ml-auto rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            Continue
          </button>
        )}
      </div>
    </section>
  );
}
