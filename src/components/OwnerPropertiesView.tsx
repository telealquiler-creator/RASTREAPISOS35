import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  CheckCircle2,
  Database,
  Edit3,
  Eye,
  FileArchive,
  Home,
  ImagePlus,
  Loader2,
  PauseCircle,
  PlayCircle,
  Plus,
  ScanSearch,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ListingOperation, PropertyType, VerificationProofImage } from '../types';
import {
  type ExtractedPropertyScreenshotData,
  type OwnerPropertyDraft,
  type OwnerPropertyStatus,
  type UnifiedPropertyRecord,
  applyExtractedScreenshotToDraft,
  createEmptyOwnerPropertyDraft,
  createOwnerPropertyRecord,
  validateOwnerPropertyDraft,
} from '../lib/unifiedProperties';
import { compressScreenshotFile } from '../lib/verifications';
import { extractImagesFromZipFile } from '../lib/listingPhotos';
import { MyAdsDashboardSection, type MyAdDraftItem } from './MyAdsDashboardSection';
import { SectionHelpButton } from './SectionHelpButton';

interface OwnerPropertiesViewProps {
  currentUserUid: string;
  currentUserName: string;
  currentUserEmail: string;
  isAdmin: boolean;
  isAdminUploadMode?: boolean;
  ownerProperties: UnifiedPropertyRecord[];
  catalogCount: number;
  unifiedActiveCount: number;
  onSaveOwnerProperty: (record: UnifiedPropertyRecord) => void;
  onSavePropertyPhotos?: (
    listingId: string,
    photos: VerificationProofImage[]
  ) => Promise<void>;
  onChangeOwnerPropertyStatus: (id: string, status: OwnerPropertyStatus) => void;
  onDeleteOwnerProperty: (id: string) => void;
  onBackToSearch: () => void;
  onNavigateView?: (view: import('../types').AppView) => void;
  onOpenHelp?: () => void;
}

const STATUS_BADGES: Record<
  OwnerPropertyStatus,
  { label: string; className: string }
> = {
  activo: {
    label: 'Activo',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  },
  pausado: {
    label: 'Pausado',
    className: 'border-amber-200 bg-amber-50 text-amber-800',
  },
  alquilado: {
    label: 'Alquilado',
    className: 'border-slate-200 bg-slate-100 text-slate-700',
  },
};

interface PendingPropertyPhoto {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export function OwnerPropertiesView({
  currentUserUid,
  currentUserName,
  currentUserEmail,
  isAdmin,
  isAdminUploadMode = false,
  ownerProperties,
  catalogCount,
  unifiedActiveCount,
  onSaveOwnerProperty,
  onSavePropertyPhotos,
  onChangeOwnerPropertyStatus,
  onDeleteOwnerProperty,
  onBackToSearch,
  onNavigateView,
  onOpenHelp,
}: OwnerPropertiesViewProps) {
  const [editingRecord, setEditingRecord] = useState<UnifiedPropertyRecord | null>(null);
  const [showForm, setShowForm] = useState<boolean>(false);
  const draftsStorageKey = `rastreapisos_ad_drafts_v1:${(currentUserEmail || currentUserUid || 'guest').toLowerCase()}`;
  const [adDrafts, setAdDrafts] = useState<MyAdDraftItem[]>(() => {
    try {
      if (typeof window === 'undefined' || !window.localStorage) return [];
      const raw = window.localStorage.getItem(draftsStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  });
  const saveDrafts = (next: MyAdDraftItem[]) => {
    setAdDrafts(next);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(draftsStorageKey, JSON.stringify(next));
      }
    } catch {
      // ignore storage errors
    }
  };
  const [draft, setDraft] = useState<OwnerPropertyDraft>(() =>
    createEmptyOwnerPropertyDraft(currentUserName)
  );
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');

  // Full-page screenshot analysis state
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const photosInputRef = useRef<HTMLInputElement | null>(null);
  const photosZipInputRef = useRef<HTMLInputElement | null>(null);
  const [screenshotDataUrl, setScreenshotDataUrl] = useState<string>('');
  const [screenshotName, setScreenshotName] = useState<string>('');
  const [analyzingScreenshot, setAnalyzingScreenshot] = useState(false);
  const [analysisSummary, setAnalysisSummary] = useState<string>('');
  const [analysisError, setAnalysisError] = useState<string>('');
  const [analysisAgencyWarning, setAnalysisAgencyWarning] = useState(false);
  const [pendingPhotos, setPendingPhotos] = useState<PendingPropertyPhoto[]>([]);
  const [photosBusy, setPhotosBusy] = useState(false);
  const [photosNotice, setPhotosNotice] = useState('');

  const isAdminView = isAdmin || isAdminUploadMode;

  const myProperties = useMemo(() => {
    if (isAdminView) return ownerProperties;
    const normalizedEmail = (currentUserEmail || '').trim().toLowerCase();
    return ownerProperties.filter((item) => {
      if (currentUserUid && item.ownerUid === currentUserUid) return true;
      if (normalizedEmail && (item.ownerEmail || '').trim().toLowerCase() === normalizedEmail) {
        return true;
      }
      return false;
    });
  }, [ownerProperties, isAdminView, currentUserUid, currentUserEmail]);

  const myActivePublishedCount = useMemo(
    () =>
      myProperties.filter(
        (item) => !item.ownerStatus || item.ownerStatus === 'activo'
      ).length,
    [myProperties]
  );

  const activeOwnerCount = useMemo(
    () =>
      ownerProperties.filter(
        (item) => !item.ownerStatus || item.ownerStatus === 'activo'
      ).length,
    [ownerProperties]
  );

  const resetForm = () => {
    setEditingRecord(null);
    setDraft(createEmptyOwnerPropertyDraft(currentUserName));
    setError('');
    setScreenshotDataUrl('');
    setScreenshotName('');
    setAnalysisSummary('');
    setAnalysisError('');
    setAnalysisAgencyWarning(false);
    setPendingPhotos([]);
    setPhotosNotice('');
  };

  const handleScreenshotFile = useCallback(async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setAnalysisError('Selecciona una imagen válida (PNG, JPG o WEBP).');
      return;
    }
    setAnalysisError('');
    setAnalysisSummary('');
    setAnalysisAgencyWarning(false);
    try {
      const compressed = await compressScreenshotFile(file);
      setScreenshotDataUrl(compressed.dataUrl);
      setScreenshotName(file.name || 'captura-anuncio.png');
    } catch (err) {
      setAnalysisError(
        err instanceof Error
          ? err.message
          : 'No se pudo preparar la captura para analizarla.'
      );
    }
  }, []);

  // Allow Ctrl+V / Cmd+V screenshot paste anywhere in this view
  useEffect(() => {
    const handlePaste = (event: ClipboardEvent) => {
      if (!showForm) return;
      const items = event.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const pastedFile = item.getAsFile();
          if (pastedFile) {
            event.preventDefault();
            void handleScreenshotFile(pastedFile);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [showForm, handleScreenshotFile]);

  const handleAnalyzeScreenshot = async () => {
    if (!screenshotDataUrl || analyzingScreenshot) return;
    setAnalyzingScreenshot(true);
    setAnalysisError('');
    setAnalysisSummary('');
    setAnalysisAgencyWarning(false);
    try {
      const res = await fetch('/api/extract-property-from-screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageDataUrl: screenshotDataUrl }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        data?: ExtractedPropertyScreenshotData;
        error?: string;
      };
      if (!res.ok || !json.ok || !json.data) {
        setAnalysisError(
          json.error ||
            'No se pudo analizar la captura. Puedes rellenar los campos manualmente.'
        );
        return;
      }
      const { next, filledFields } = applyExtractedScreenshotToDraft(draft, json.data);
      setDraft(next);
      setAnalysisAgencyWarning(json.data.isParticular === false);
      const summaryParts: string[] = [];
      if (filledFields.length > 0) {
        summaryParts.push(`Campos rellenados: ${filledFields.join(', ')}.`);
      }
      if (json.data.summary) {
        summaryParts.push(json.data.summary);
      }
      setAnalysisSummary(
        summaryParts.join(' ') ||
          'Análisis completado. Revisa y completa los datos que falten.'
      );
    } catch {
      setAnalysisError(
        'Error de conexión al analizar la captura. Puedes completar el formulario manualmente.'
      );
    } finally {
      setAnalyzingScreenshot(false);
    }
  };

  const handleAddPropertyPhotos = async (files: File[], sourceLabel: string) => {
    if (files.length === 0) return;
    setPhotosBusy(true);
    setPhotosNotice('');
    try {
      const added: PendingPropertyPhoto[] = [];
      for (const file of files.slice(0, 30)) {
        const compressed = await compressScreenshotFile(file);
        added.push({
          id: `pf-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          name: (file.name || 'Foto del inmueble').slice(0, 120),
          dataUrl: compressed.dataUrl,
          width: compressed.width,
          height: compressed.height,
          sizeBytes: compressed.sizeBytes,
        });
      }
      setPendingPhotos((prev) => [...prev, ...added].slice(0, 30));
      setPhotosNotice(
        `${added.length} foto${added.length === 1 ? '' : 's'} añadida${added.length === 1 ? '' : 's'} (${sourceLabel}).`
      );
    } catch (err) {
      setPhotosNotice(
        err instanceof Error ? err.message : 'No se pudieron procesar algunas fotos.'
      );
    } finally {
      setPhotosBusy(false);
    }
  };

  const handleEdit = (record: UnifiedPropertyRecord) => {
    setEditingRecord(record);
    setDraft({
      operation: record.operation || 'Alquiler',
      type: record.type,
      price: String(record.price),
      city: record.city,
      province: record.province,
      neighborhood: record.neighborhood,
      street: record.street,
      streetNumber: record.streetNumber || '',
      areaSqm: String(record.areaSqm),
      rooms: String(record.rooms),
      bathrooms: String(record.bathrooms),
      hasElevator: record.hasElevator,
      isFurnished: record.isFurnished,
      hasTerrace: Boolean(record.hasTerrace),
      hasAirConditioning: Boolean(record.hasAirConditioning),
      advertiserName: record.advertiserName,
      phoneFull: record.phoneFull,
      description: record.description,
      confirmParticular: true,
    });
    setShowForm(true);
    setError('');
    setFeedback('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const validationError = validateOwnerPropertyDraft(draft);
    if (validationError) {
      setError(validationError);
      setFeedback('');
      return;
    }

    const baseRecord = createOwnerPropertyRecord({
      draft,
      ownerUid: editingRecord?.ownerUid ?? currentUserUid,
      ownerEmail: editingRecord?.ownerEmail ?? currentUserEmail,
      existingCount: ownerProperties.length,
      existingRecord: editingRecord,
    });
    const record: UnifiedPropertyRecord =
      pendingPhotos.length > 0
        ? {
            ...baseRecord,
            photosCount: (editingRecord?.photosCount ?? 0) + pendingPhotos.length,
          }
        : baseRecord;

    onSaveOwnerProperty(record);

    if (pendingPhotos.length > 0 && onSavePropertyPhotos) {
      const proofs: VerificationProofImage[] = pendingPhotos.map((p) => ({
        id: `lp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        listingId: record.id,
        verificationId: record.id,
        verifierUid: currentUserUid || 'admin',
        kind: 'foto_inmueble',
        caption: p.name,
        dataUrl: p.dataUrl,
        seenPhone: draft.phoneFull.trim(),
        width: p.width,
        height: p.height,
        sizeBytes: p.sizeBytes,
        uploadedAt: new Date().toISOString(),
      }));
      await onSavePropertyPhotos(record.id, proofs);
    }

    setFeedback(
      editingRecord
        ? `Propiedad ${record.rastreaReference} actualizada.`
        : `¡Propiedad ${record.rastreaReference} dada de alta${
            pendingPhotos.length > 0
              ? ` con ${pendingPhotos.length} foto${pendingPhotos.length === 1 ? '' : 's'}`
              : ''
          }! Ya está visible para los usuarios.`
    );
    resetForm();
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#dce3ec] bg-white px-5 py-4 shadow-xs">
        <div>
          <button
            type="button"
            onClick={onBackToSearch}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[#4f6278] transition-colors hover:text-[#06143d]"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver al listado</span>
          </button>
          <h1 className="mt-1 font-display text-xl font-extrabold text-[#06143d] sm:text-2xl">
            {isAdminUploadMode
              ? 'Mis anuncios · Gestión Admin'
              : 'Mis anuncios'}
          </h1>
          <p className="mt-0.5 text-xs text-[#4f6278]">
            Sube o pega una captura completa de la web para extraer los datos automáticamente, añade las fotos y da de alta la propiedad en el listado.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenHelp && (
            <SectionHelpButton
              tourId="mis-anuncios"
              onClick={onOpenHelp}
              label="Ver recorrido de Mis anuncios"
            />
          )}
          <button
            type="button"
            onClick={() => {
              if (showForm && !editingRecord) {
                setShowForm(false);
              } else {
                resetForm();
                setShowForm(true);
              }
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-[#ff4d36] px-4 text-xs font-extrabold text-white transition-colors hover:bg-[#e53e28]"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{editingRecord ? 'Nueva propiedad' : 'Dar de alta propiedad'}</span>
          </button>
        </div>
      </div>

      {/* Summary: Admin sees full global breakdown; non-admin sees only their own published total */}
      {isAdminView ? (
        <div
          data-testid="my-ads-admin-summary"
          className="grid grid-cols-2 gap-3 sm:grid-cols-4"
        >
          <div className="rounded-xl border border-[#dce3ec] bg-white p-3.5">
            <p className="flex items-center gap-1 text-[11px] font-bold text-[#4f6278]">
              <Database className="h-3.5 w-3.5 text-[#0f2342]" aria-hidden="true" />
              <span>Total publicados</span>
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#06143d] tabular-nums">
              {unifiedActiveCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#dce3ec] bg-white p-3.5">
            <p className="text-[11px] font-bold text-[#4f6278]">Del listado importado</p>
            <p className="mt-1 text-2xl font-extrabold text-[#0f2342] tabular-nums">
              {catalogCount}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <p className="text-[11px] font-bold text-[#065f46]">Altas de propietario activas</p>
            <p className="mt-1 text-2xl font-extrabold text-[#0b7a4b] tabular-nums">
              {activeOwnerCount}
            </p>
          </div>
          <div className="rounded-xl border border-[#dce3ec] bg-white p-3.5">
            <p className="text-[11px] font-bold text-[#4f6278]">Mis propiedades</p>
            <p className="mt-1 text-2xl font-extrabold text-[#0073b7] tabular-nums">
              {myProperties.length}
            </p>
          </div>
        </div>
      ) : (
        <div data-testid="my-ads-owner-summary" className="grid grid-cols-1 gap-3 sm:max-w-xs">
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3.5">
            <p className="flex items-center gap-1.5 text-[11px] font-bold text-[#065f46]">
              <Database className="h-3.5 w-3.5 text-[#0b7a4b]" aria-hidden="true" />
              <span>Total publicados</span>
            </p>
            <p className="mt-1 text-2xl font-extrabold text-[#0b7a4b] tabular-nums">
              {myActivePublishedCount}
            </p>
          </div>
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-bold text-emerald-900"
        >
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#0b7a4b]" aria-hidden="true" />
            <span>{feedback}</span>
          </span>
          <button
            type="button"
            onClick={onBackToSearch}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-[#0b7a4b] px-3 py-1.5 text-[11px] font-extrabold text-white hover:bg-[#09623d]"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ver en el buscador</span>
          </button>
        </div>
      )}

      {/* Create / Edit Property Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="rounded-2xl border border-[#dce3ec] bg-white p-5 shadow-xs sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#e6ecf2] pb-3">
            <h2 className="flex items-center gap-2 font-display text-lg font-extrabold text-[#06143d]">
              <Building2 className="h-5 w-5 text-[#ff4d36]" aria-hidden="true" />
              <span>
                {editingRecord
                  ? `Editar propiedad ${editingRecord.rastreaReference}`
                  : 'Alta directa de propiedad'}
              </span>
            </h2>
            {editingRecord && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-bold text-[#4f6278] hover:text-[#06143d]"
              >
                Cancelar edición
              </button>
            )}
          </div>

          {/* Step 1: Full-page screenshot upload & AI extraction */}
          <div
            data-testid="property-screenshot-importer"
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const dropped = e.dataTransfer.files?.[0];
              if (dropped) void handleScreenshotFile(dropped);
            }}
            className="mt-4 rounded-xl border border-[#bfdbfe] bg-[#eff6ff]/70 p-4"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#06143d]">
                  <ScanSearch className="h-4 w-4 text-[#0073b7]" aria-hidden="true" />
                  <span>1. Cargar captura completa de la web (relleno automático con IA)</span>
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#334155]">
                  Sube, arrastra o pega (<kbd className="rounded border border-[#cbd5e1] bg-white px-1 py-0.2 text-[10px] font-bold">Ctrl+V</kbd>) una captura completa del anuncio y pulsa analizar para rellenar todos los campos.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={screenshotInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void handleScreenshotFile(file);
                  }}
                />
                <button
                  type="button"
                  data-testid="property-screenshot-upload-btn"
                  onClick={() => screenshotInputRef.current?.click()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#0073b7]/30 bg-white px-3 text-xs font-extrabold text-[#0073b7] hover:bg-[#e0f2fe]"
                >
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{screenshotDataUrl ? 'Cambiar captura' : 'Añadir pantalla'}</span>
                </button>
                <button
                  type="button"
                  data-testid="property-screenshot-analyze-btn"
                  disabled={!screenshotDataUrl || analyzingScreenshot}
                  onClick={() => void handleAnalyzeScreenshot()}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#06143d] px-3.5 text-xs font-extrabold text-white transition-colors hover:bg-[#0f2342] disabled:cursor-not-allowed disabled:opacity-45"
                >
                  {analyzingScreenshot ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {analyzingScreenshot
                      ? 'Analizando imagen…'
                      : 'Analizar y rellenar datos'}
                  </span>
                </button>
              </div>
            </div>

            {screenshotDataUrl && (
              <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-[#cbd5e1] bg-white p-2.5">
                <img
                  src={screenshotDataUrl}
                  alt="Vista previa de la captura del anuncio"
                  className="h-20 w-28 shrink-0 rounded-md border border-[#e2e8f0] object-cover object-top"
                />
                <div className="min-w-0 flex-1 text-xs">
                  <p className="truncate font-bold text-[#06143d]">
                    {screenshotName || 'Captura cargada'}
                  </p>
                  <p className="mt-0.5 text-[11px] text-[#64748b]">
                    Lista para extraer operación, tipo, precio, dirección, m², habitaciones, teléfono y descripción.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setScreenshotDataUrl('');
                    setScreenshotName('');
                    setAnalysisSummary('');
                    setAnalysisError('');
                    setAnalysisAgencyWarning(false);
                  }}
                  aria-label="Quitar captura"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[#64748b] hover:bg-slate-100 hover:text-[#06143d]"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            )}

            {analysisSummary && (
              <p
                role="status"
                className="mt-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-900"
              >
                {analysisSummary}
              </p>
            )}
            {analysisAgencyWarning && (
              <p
                role="alert"
                className="mt-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-bold text-amber-900"
              >
                Aviso: la captura parece corresponder a una inmobiliaria o profesional. Verifica que sea un propietario particular antes de dar de alta el inmueble.
              </p>
            )}
            {analysisError && (
              <p
                role="alert"
                className="mt-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
              >
                {analysisError}
              </p>
            )}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label htmlFor="own-op" className="block text-xs font-bold text-[#0f2342]">
                Operación
              </label>
              <select
                id="own-op"
                value={draft.operation}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    operation: e.target.value as ListingOperation,
                  }))
                }
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] bg-white px-3 text-sm text-[#06143d]"
              >
                <option value="Alquiler">Alquiler</option>
                <option value="Venta">Venta</option>
              </select>
            </div>

            <div>
              <label htmlFor="own-type" className="block text-xs font-bold text-[#0f2342]">
                Tipo de inmueble
              </label>
              <select
                id="own-type"
                value={draft.type}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    type: e.target.value as PropertyType,
                  }))
                }
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] bg-white px-3 text-sm text-[#06143d]"
              >
                <option value="Piso">Piso</option>
                <option value="Habitación">Habitación</option>
                <option value="Estudio">Estudio</option>
                <option value="Ático">Ático</option>
              </select>
            </div>

            <div>
              <label htmlFor="own-price" className="block text-xs font-bold text-[#0f2342]">
                Precio (€) *
              </label>
              <input
                id="own-price"
                type="number"
                min={50}
                value={draft.price}
                onChange={(e) => setDraft((prev) => ({ ...prev, price: e.target.value }))}
                placeholder="Ej. 850"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-city" className="block text-xs font-bold text-[#0f2342]">
                Localidad *
              </label>
              <input
                id="own-city"
                type="text"
                value={draft.city}
                onChange={(e) => setDraft((prev) => ({ ...prev, city: e.target.value }))}
                placeholder="Ej. València"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-neighborhood" className="block text-xs font-bold text-[#0f2342]">
                Barrio / zona *
              </label>
              <input
                id="own-neighborhood"
                type="text"
                value={draft.neighborhood}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, neighborhood: e.target.value }))
                }
                placeholder="Ej. Russafa"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-street" className="block text-xs font-bold text-[#0f2342]">
                Calle (opcional)
              </label>
              <input
                id="own-street"
                type="text"
                value={draft.street}
                onChange={(e) => setDraft((prev) => ({ ...prev, street: e.target.value }))}
                placeholder="Ej. Calle Sueca"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-area" className="block text-xs font-bold text-[#0f2342]">
                Superficie (m²) *
              </label>
              <input
                id="own-area"
                type="number"
                min={8}
                value={draft.areaSqm}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, areaSqm: e.target.value }))
                }
                placeholder="Ej. 78"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-rooms" className="block text-xs font-bold text-[#0f2342]">
                Habitaciones *
              </label>
              <input
                id="own-rooms"
                type="number"
                min={1}
                value={draft.rooms}
                onChange={(e) => setDraft((prev) => ({ ...prev, rooms: e.target.value }))}
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-baths" className="block text-xs font-bold text-[#0f2342]">
                Baños
              </label>
              <input
                id="own-baths"
                type="number"
                min={1}
                value={draft.bathrooms}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, bathrooms: e.target.value }))
                }
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div>
              <label htmlFor="own-contact-name" className="block text-xs font-bold text-[#0f2342]">
                Nombre de contacto *
              </label>
              <input
                id="own-contact-name"
                type="text"
                value={draft.advertiserName}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, advertiserName: e.target.value }))
                }
                placeholder="Ej. Ana"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label htmlFor="own-phone" className="block text-xs font-bold text-[#0f2342]">
                Teléfono / WhatsApp directo *
              </label>
              <input
                id="own-phone"
                type="tel"
                value={draft.phoneFull}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, phoneFull: e.target.value }))
                }
                placeholder="Ej. 612 345 678"
                className="mt-1 h-10 w-full rounded-lg border border-[#cbd5e1] px-3 text-sm text-[#06143d]"
              />
            </div>
          </div>

          <div className="mt-4 flex flex-wrap gap-4 text-xs font-semibold text-[#0f2342]">
            {[
              { key: 'isFurnished' as const, label: 'Amueblado' },
              { key: 'hasElevator' as const, label: 'Ascensor' },
              { key: 'hasTerrace' as const, label: 'Terraza' },
              { key: 'hasAirConditioning' as const, label: 'Aire acondicionado' },
            ].map((feat) => (
              <label key={feat.key} className="inline-flex cursor-pointer items-center gap-2">
                <input
                  type="checkbox"
                  checked={draft[feat.key]}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [feat.key]: e.target.checked }))
                  }
                  className="h-4 w-4 rounded border-[#cbd5e1] accent-[#0f2342]"
                />
                <span>{feat.label}</span>
              </label>
            ))}
          </div>

          <div className="mt-4">
            <label htmlFor="own-desc" className="block text-xs font-bold text-[#0f2342]">
              Descripción y condiciones básicas
            </label>
            <textarea
              id="own-desc"
              rows={3}
              value={draft.description}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, description: e.target.value }))
              }
              placeholder="Ej. Luminoso piso recién pintado, estancia mínima 1 año, fianza 1 mes, se admiten visitas esta semana."
              className="mt-1 w-full rounded-lg border border-[#cbd5e1] px-3 py-2 text-sm text-[#06143d]"
            />
          </div>

          {/* Step 2: Property photos upload */}
          <div
            data-testid="property-photos-uploader"
            className="mt-4 rounded-xl border border-[#dce3ec] bg-[#f8fafc] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-extrabold text-[#06143d]">
                  <ImagePlus className="h-4 w-4 text-[#0b7a4b]" aria-hidden="true" />
                  <span>2. Fotos del inmueble ({pendingPhotos.length})</span>
                </p>
                <p className="mt-0.5 text-[11.5px] text-[#4f6278]">
                  Añade una o varias fotos (.jpg, .png, .webp) o un archivo .zip con todas las fotos del anuncio.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={photosInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    e.target.value = '';
                    void handleAddPropertyPhotos(files, 'selección manual');
                  }}
                />
                <input
                  ref={photosZipInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={(e) => {
                    const zipFile = e.target.files?.[0];
                    e.target.value = '';
                    if (!zipFile) return;
                    void extractImagesFromZipFile(zipFile).then(({ files }) =>
                      handleAddPropertyPhotos(files, zipFile.name)
                    );
                  }}
                />
                <button
                  type="button"
                  disabled={photosBusy}
                  onClick={() => photosInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#06143d] hover:bg-slate-50 disabled:opacity-50"
                >
                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Añadir fotos</span>
                </button>
                <button
                  type="button"
                  disabled={photosBusy}
                  onClick={() => photosZipInputRef.current?.click()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#cbd5e1] bg-white px-3 text-xs font-bold text-[#06143d] hover:bg-slate-50 disabled:opacity-50"
                >
                  <FileArchive className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Subir .zip</span>
                </button>
              </div>
            </div>

            {photosNotice && (
              <p className="mt-2 text-[11.5px] font-semibold text-[#0b7a4b]">
                {photosNotice}
              </p>
            )}

            {pendingPhotos.length > 0 && (
              <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5 md:grid-cols-6">
                {pendingPhotos.map((photo) => (
                  <div
                    key={photo.id}
                    className="group relative overflow-hidden rounded-lg border border-[#dce3ec] bg-white"
                  >
                    <img
                      src={photo.dataUrl}
                      alt={photo.name}
                      className="h-16 w-full object-cover"
                    />
                    <button
                      type="button"
                      aria-label={`Quitar foto ${photo.name}`}
                      onClick={() =>
                        setPendingPhotos((prev) =>
                          prev.filter((item) => item.id !== photo.id)
                        )
                      }
                      className="absolute top-1 right-1 flex h-5 w-5 items-center justify-center rounded-full bg-[#06143d]/80 text-white opacity-90 hover:bg-rose-600"
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-[#4f6278]">
            <input
              type="checkbox"
              checked={draft.confirmParticular}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, confirmParticular: e.target.checked }))
              }
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-[#cbd5e1] accent-[#0b7a4b]"
            />
            <span>
              Confirmo que soy el propietario particular o gestor directo sin comisión de
              agencia y autorizo que esta ficha se unifique con el listado público de
              RastreaPisos.
            </span>
          </label>

          {error && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800"
            >
              {error}
            </p>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <button
              type="submit"
              className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#0b7a4b] px-5 text-sm font-extrabold text-white transition-colors hover:bg-[#09623d]"
            >
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              <span>
                {editingRecord ? 'Guardar cambios' : 'Publicar anuncio'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                const nextDraft: MyAdDraftItem = {
                  id: `draft_${Date.now()}`,
                  title: `${draft.type} en ${draft.neighborhood || draft.city || 'sin ubicación'}`,
                  city: draft.city || '',
                  neighborhood: draft.neighborhood || '',
                  price: Number(draft.price) || 0,
                  operation: draft.operation || 'Alquiler',
                  propertyType: draft.type || 'Piso',
                  savedAt: new Date().toISOString(),
                };
                saveDrafts([nextDraft, ...adDrafts]);
                setFeedback('Borrador guardado en Mis anuncios › Borradores.');
                setShowForm(false);
              }}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#cfd6df] bg-white px-4 text-xs font-extrabold text-[#0f2342] hover:bg-[#f8fafc]"
            >
              <span>Guardar borrador</span>
            </button>
            <button
              type="button"
              onClick={resetForm}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-[#dce3ec] bg-white px-4 text-xs font-bold text-[#4f6278] hover:text-[#06143d]"
            >
              Limpiar formulario
            </button>
          </div>
        </form>
      )}

      {/* Mis anuncios dashboard (Publicados / No publicados / Borradores + utilidades) */}
      <MyAdsDashboardSection
        isAdmin={isAdmin}
        properties={myProperties}
        drafts={adDrafts}
        onPublishNew={() => {
          resetForm();
          setShowForm(true);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onEditProperty={handleEdit}
        onChangeStatus={onChangeOwnerPropertyStatus}
        onDeleteProperty={onDeleteOwnerProperty}
        onDeleteDraft={(id) => saveDrafts(adDrafts.filter((d) => d.id !== id))}
        onNavigateView={onNavigateView}
      />
    </div>
  );
}
