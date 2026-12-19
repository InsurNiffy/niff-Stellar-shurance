import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_DOCUMENT_SIZE_BYTES = 10 * 1024 * 1024;

export const ACCEPTED_DOCUMENT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'] as const;

export type AcceptedDocumentType = (typeof ACCEPTED_DOCUMENT_TYPES)[number];

export interface ClaimDocument {
  id: string;
  name: string;
  type: AcceptedDocumentType;
  size: number;
  lastModified: number;
}

export interface ClaimDraft {
  claimDetails: Record<string, unknown>;
  documents: ClaimDocument[];
}

export interface DocumentValidationError {
  fileName: string;
  reason: 'unsupported-type' | 'too-large';
  message: string;
}

export interface UseDraftPersistenceResult {
  draft: ClaimDraft;
  documents: ClaimDocument[];
  documentErrors: DocumentValidationError[];
  isHydrated: boolean;
  updateClaimDetails: (patch: Record<string, unknown>) => void;
  addDocuments: (files: FileList | File[]) => void;
  removeDocument: (id: string) => void;
  clearDocumentErrors: () => void;
  resetDraft: () => void;
}

const STORAGE_KEY = 'claims:new:draft';

const isAcceptedDocumentType = (type: string): type is AcceptedDocumentType =>
  (ACCEPTED_DOCUMENT_TYPES as readonly string[]).includes(type);

const createDocumentId = (file: File): string =>
  `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2, 8)}`;

const emptyDraft = (): ClaimDraft => ({ claimDetails: {}, documents: [] });

const readStoredDraft = (): ClaimDraft => {
  if (typeof window === 'undefined') {
    return emptyDraft();
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return emptyDraft();
    }

    const parsed = JSON.parse(raw) as Partial<ClaimDraft>;
    const documents = Array.isArray(parsed.documents)
      ? parsed.documents.filter(
          (doc): doc is ClaimDocument =>
            !!doc &&
            typeof doc.id === 'string' &&
            typeof doc.name === 'string' &&
            typeof doc.type === 'string' &&
            isAcceptedDocumentType(doc.type) &&
            typeof doc.size === 'number' &&
            typeof doc.lastModified === 'number',
        )
      : [];

    return {
      claimDetails:
        parsed.claimDetails && typeof parsed.claimDetails === 'object' ? parsed.claimDetails : {},
      documents,
    };
  } catch {
    return emptyDraft();
  }
};

export function useDraftPersistence(): UseDraftPersistenceResult {
  const [draft, setDraft] = useState<ClaimDraft>(emptyDraft);
  const [documentErrors, setDocumentErrors] = useState<DocumentValidationError[]>([]);
  const [isHydrated, setIsHydrated] = useState(false);
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    if (hasHydratedRef.current) {
      return;
    }
    hasHydratedRef.current = true;
    setDraft(readStoredDraft());
    setIsHydrated(true);
  }, []);

  useEffect(() => {
    if (!isHydrated || typeof window === 'undefined') {
      return;
    }

    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage quota or availability errors; the in-memory draft still works.
    }
  }, [draft, isHydrated]);

  const updateClaimDetails = useCallback((patch: Record<string, unknown>) => {
    setDraft((prev) => ({
      ...prev,
      claimDetails: { ...prev.claimDetails, ...patch },
    }));
  }, []);

  const addDocuments = useCallback((files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (incoming.length === 0) {
      return;
    }

    const errors: DocumentValidationError[] = [];
    const accepted: ClaimDocument[] = [];

    for (const file of incoming) {
      if (!isAcceptedDocumentType(file.type)) {
        errors.push({
          fileName: file.name,
          reason: 'unsupported-type',
          message: `${file.name} is not a supported file type. Please upload photos (JPEG, PNG, WebP, GIF) or PDFs.`,
        });
        continue;
      }

      if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
        errors.push({
          fileName: file.name,
          reason: 'too-large',
          message: `${file.name} exceeds the 10 MB size limit.`,
        });
        continue;
      }

      accepted.push({
        id: createDocumentId(file),
        name: file.name,
        type: file.type,
        size: file.size,
        lastModified: file.lastModified,
      });
    }

    setDocumentErrors(errors);

    if (accepted.length > 0) {
      setDraft((prev) => ({
        ...prev,
        documents: [...prev.documents, ...accepted],
      }));
    }
  }, []);

  const removeDocument = useCallback((id: string) => {
    setDraft((prev) => ({
      ...prev,
      documents: prev.documents.filter((doc) => doc.id !== id),
    }));
  }, []);

  const clearDocumentErrors = useCallback(() => {
    setDocumentErrors([]);
  }, []);

  const resetDraft = useCallback(() => {
    setDraft(emptyDraft());
    setDocumentErrors([]);
  }, []);

  return {
    draft,
    documents: draft.documents,
    documentErrors,
    isHydrated,
    updateClaimDetails,
    addDocuments,
    removeDocument,
    clearDocumentErrors,
    resetDraft,
  };
}

export default useDraftPersistence;
