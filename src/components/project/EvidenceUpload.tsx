import { useRef, useState, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Camera, X, Loader2, AlertCircle, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/EmptyState';
import { FileIcon, formatFileSize } from '@/components/ui/FileIcon';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { supabase } from '@/lib/supabase/client';
import { submitSiteUpdate, isSiteUpdatesUnavailable } from '@/lib/supabase/site-updates';
import { compressImageForUpload } from '@/lib/mobile/compress-image';
import { notifyAdmins } from '@/lib/supabase/notifications';
import { trackEvent } from '@/lib/analytics';
import {
  getStorageLimit,
  getProjectStorageUsed,
  formatBytes,
} from '@/lib/storage-limits';
import { cn } from '@/lib/utils';
import { useT } from '@/lib/i18n';

interface EvidenceUploadProps {
  canUploadEvidence?: boolean;
  projectId: string;
  stageId: string;
  substageId: string;
  existingUrls: string[];
  onUploadComplete: (newUrls: string[]) => void;
  tier: string;
  projectName?: string;
  stageName?: string;
  substageName?: string;
}

interface UploadingFile {
  id: string;
  name: string;
  size: number;
  progress: number;
  error: string | null;
  done: boolean;
}

interface ThumbnailItem {
  path: string;
  isImage: boolean;
  fileName: string;
  signedUrl: string | null;
  loadingSignedUrl: boolean;
}

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

function isImagePath(path: string): boolean {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  return ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext);
}

function fileNameFromPath(path: string): string {
  return path.split('/').pop() ?? path;
}

function buildStoragePath(
  projectId: string,
  stageId: string,
  substageId: string,
  fileName: string
): string {
  return `${projectId}/${stageId}/${substageId}/${Date.now()}_${fileName}`;
}

function useThumbnails(paths: string[]) {
  const [items, setItems] = useState<ThumbnailItem[]>([]);

  useEffect(() => {
    const normalized: ThumbnailItem[] = paths.map((path) => ({
      path,
      isImage: isImagePath(path),
      fileName: fileNameFromPath(path),
      signedUrl: null,
      loadingSignedUrl: isImagePath(path),
    }));
    setItems(normalized);

    let cancelled = false;

    const imagePaths = normalized.filter((item) => item.isImage);

    (async () => {
      for (const item of imagePaths) {
        const { data } = await supabase.storage
          .from('evidence')
          .createSignedUrl(item.path, 3600);

        if (cancelled) return;

        const signedUrl = data?.signedUrl ?? null;

        setItems((prev) =>
          prev.map((p) =>
            p.path === item.path
              ? { ...p, signedUrl, loadingSignedUrl: false }
              : p
          )
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [paths.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  return items;
}

export function EvidenceUpload({
  canUploadEvidence = false,
  projectId,
  stageId,
  substageId,
  existingUrls,
  onUploadComplete,
  tier,
  projectName,
  stageName,
  substageName,
}: EvidenceUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFile[]>([]);
  const [globalError, setGlobalError] = useState<string | null>(null);
  const [sizeErrors, setSizeErrors] = useState<string[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [storageUsed, setStorageUsed] = useState<number | null>(null);

  const storageLimit = getStorageLimit(tier);
  const hasStorageLimit = storageLimit !== Infinity;

  // Fetch storage usage for limited tiers
  useEffect(() => {
    if (!hasStorageLimit) return;
    getProjectStorageUsed(supabase, projectId).then(setStorageUsed).catch(() => {});
  }, [projectId, hasStorageLimit]);

  const t = useT();
  const thumbnails = useThumbnails(existingUrls);

  const updateFileProgress = useCallback(
    (id: string, patch: Partial<UploadingFile>) => {
      setUploadingFiles((prev) =>
        prev.map((f) => (f.id === id ? { ...f, ...patch } : f))
      );
    },
    []
  );

  const animateProgress = useCallback(
    (id: string): (() => void) => {
      const interval = setInterval(() => {
        setUploadingFiles((prev) =>
          prev.map((f) => {
            if (f.id !== id || f.progress >= 90) return f;
            return { ...f, progress: Math.min(f.progress + 8, 90) };
          })
        );
      }, 120);
      return () => clearInterval(interval);
    },
    []
  );

  const handleFileChange = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      if (!canUploadEvidence) return;
      const fileList = e.target.files;
      if (!fileList || fileList.length === 0) return;

      const files = Array.from(fileList);

      const sizeErrs: string[] = [];
      const validFiles: File[] = [];

      for (const file of files) {
        if (file.size > MAX_FILE_BYTES) {
          sizeErrs.push(
            t('evidence.exceedsLimit', { name: file.name, size: formatFileSize(file.size) })
          );
        } else {
          validFiles.push(file);
        }
      }

      setSizeErrors(sizeErrs);
      setGlobalError(null);

      if (inputRef.current) inputRef.current.value = '';

      if (validFiles.length === 0) return;

      // Check storage limit for capped tiers
      if (hasStorageLimit) {
        const used = storageUsed ?? await getProjectStorageUsed(supabase, projectId);
        const totalFileSize = validFiles.reduce((sum, f) => sum + f.size, 0);
        if (used + totalFileSize > storageLimit) {
          setGlobalError(t('project.documents.storageFull'));
          return;
        }
      }

      const entries: UploadingFile[] = validFiles.map((file) => ({
        id: `${Date.now()}_${file.name}`,
        name: file.name,
        size: file.size,
        progress: 0,
        error: null,
        done: false,
      }));

      setUploadingFiles(entries);
      setUploading(true);

      const uploadedPaths: string[] = [];

      for (const entry of entries) {
        const rawFile = validFiles.find((f) => f.name === entry.name)!;
        const file = await compressImageForUpload(rawFile);
        const storagePath = buildStoragePath(projectId, stageId, substageId, file.name);

        const stopAnimation = animateProgress(entry.id);

        const { error } = await supabase.storage
          .from('evidence')
          .upload(storagePath, file, { upsert: false });

        stopAnimation();

        if (error) {
          console.error('[evidence upload] error:', error);
          updateFileProgress(entry.id, {
            progress: 0,
            error: error.message ?? t('evidence.uploadFailed'),
            done: false,
          });
          setGlobalError(t('evidence.someUploadFailed'));
        } else {
          updateFileProgress(entry.id, { progress: 100, done: true, error: null });
          uploadedPaths.push(storagePath);
        }
      }

      if (uploadedPaths.length > 0) {
        const newUrls = [...existingUrls, ...uploadedPaths];

        // The record and the index, in one transaction (088). `submit_site_update()`
        // files who/when/which stage and appends these paths to `evidence_urls` — or
        // neither, if it fails. The direct column write below is only the fallback for
        // a deployment where 088 has not been applied yet; it goes when 088 is live
        // everywhere, and with it the last browser write to the evidence index.
        let dbError: unknown = null;
        try {
          await submitSiteUpdate({
            stageId, substageId, paths: uploadedPaths,
            clientRef: crypto.randomUUID(),
          });
        } catch (err) {
          if (isSiteUpdatesUnavailable(err)) {
            const { error } = await supabase
              .from('project_substages')
              .update({ evidence_urls: newUrls })
              .eq('id', substageId);
            dbError = error;
          } else {
            dbError = err;
          }
        }

        if (dbError) {
          console.error('[evidence] could not record the upload:', dbError);
          setGlobalError(t('evidence.saveRefsFailed'));
        } else {
          onUploadComplete(newUrls);

          // Refresh storage usage
          if (hasStorageLimit) {
            getProjectStorageUsed(supabase, projectId).then(setStorageUsed).catch(() => {});
          }

          trackEvent('evidence_uploaded', { tier });

          // Notify admins for jalla_verify projects (fire-and-forget)
          if (tier === 'jalla_verify' || tier === 'pro') {
            notifyAdmins(
              'evidence_uploaded',
              'New Evidence Uploaded',
              [projectName, stageName, substageName].filter(Boolean).join(' › '),
              { project_id: projectId, substage_id: substageId },
            ).catch(() => {});
          }
        }
      }

      setUploading(false);

      setTimeout(() => {
        setUploadingFiles((prev) => prev.filter((f) => !f.done));
      }, 1200);
    },
    [
      projectId,
      stageId,
      substageId,
      existingUrls,
      onUploadComplete,
      animateProgress,
      updateFileProgress,
      hasStorageLimit,
      storageLimit,
      storageUsed,
      tier,
      projectName,
      stageName,
      substageName,
      canUploadEvidence,
    ]
  );

  const handleDeleteConfirm = useCallback(async () => {
    if (!canUploadEvidence || !deleteTarget) return;
    setDeleting(true);

    const newUrls = existingUrls.filter((u) => u !== deleteTarget);

    const { error } = await supabase
      .from('project_substages')
      .update({ evidence_urls: newUrls })
      .eq('id', substageId);

    if (error) {
      setGlobalError(t('evidence.removeFailed'));
    } else {
      onUploadComplete(newUrls);
      if (hasStorageLimit) {
        getProjectStorageUsed(supabase, projectId).then(setStorageUsed).catch(() => {});
      }
    }

    setDeleting(false);
    setDeleteTarget(null);
  }, [deleteTarget, existingUrls, substageId, onUploadComplete, hasStorageLimit, projectId, canUploadEvidence]);

  const handleRetry = useCallback(() => {
    setGlobalError(null);
    setSizeErrors([]);
    setUploadingFiles([]);
    inputRef.current?.click();
  }, []);

  if (!canUploadEvidence) return null;
  return (
    <div className="w-full font-sans">
      {/* Hidden file input */}
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.pdf"
        multiple
        className="sr-only"
        onChange={handleFileChange}
        aria-hidden="true"
        tabIndex={-1}
      />

      {/* Upload button + storage usage */}
      <div className="flex items-center gap-4 flex-wrap">
        <Button
          type="button"
          variant="outline"
          className="w-full sm:w-auto gap-2"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          aria-label={t('a11y.uploadEvidence')}
        >
          {uploading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Camera className="size-4" aria-hidden="true" />
          )}
          <span>{uploading ? t('common.uploading') : t('evidence.uploadBtn')}</span>
        </Button>

        {/* Storage usage bar (Self Verify only) */}
        {hasStorageLimit && storageUsed !== null && (
          <div className="flex items-center gap-2 text-xs text-brand-mid-grey">
            <div className="w-24 h-1.5 rounded-full bg-brand-border-grey overflow-hidden">
              <div
                className={cn(
                  'h-full rounded-full transition-all',
                  storageUsed / storageLimit > 0.9
                    ? 'bg-state-alert'
                    : storageUsed / storageLimit > 0.7
                    ? 'bg-state-held'
                    : 'bg-brand-green'
                )}
                style={{ width: `${Math.min((storageUsed / storageLimit) * 100, 100)}%` }}
              />
            </div>
            <span>
              {formatBytes(storageUsed)} / {formatBytes(storageLimit)}
            </span>
          </div>
        )}
      </div>

      {/* Size validation errors */}
      <AnimatePresence>
        {sizeErrors.length > 0 && (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="mt-3 space-y-1"
            aria-live="polite"
          >
            {sizeErrors.map((err) => (
              <li
                key={err}
                className="flex items-start gap-1.5 text-xs text-state-alert"
              >
                <AlertCircle className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                <span>{err}</span>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>

      {/* Global error */}
      <AnimatePresence>
        {globalError && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18 }}
            className="mt-3 flex items-start gap-2 rounded-lg border border-state-alert/30 bg-brand-off-white px-3 py-2.5"
            role="alert"
          >
            <AlertCircle className="mt-px size-4 shrink-0 text-state-alert" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-state-alert">{globalError}</p>
            </div>
            <button
              type="button"
              onClick={handleRetry}
              className="shrink-0 inline-flex items-center gap-1 text-xs font-medium text-state-alert hover:text-state-alert focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-state-alert rounded"
              aria-label={t('a11y.retryUpload')}
            >
              <RefreshCw className="size-3" aria-hidden="true" />
              {t('common.retry')}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active upload progress rows */}
      <AnimatePresence>
        {uploadingFiles.length > 0 && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="mt-4 space-y-3"
            aria-live="polite"
            aria-label={t('a11y.uploadProgress')}
          >
            {uploadingFiles.map((f) => (
              <motion.div
                key={f.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="rounded-xl border border-brand-border-grey bg-brand-off-white px-3 py-2.5"
              >
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className="text-xs font-medium text-brand-near-black truncate max-w-[60%]"
                    title={f.name}
                  >
                    {f.name}
                  </span>
                  <span className="text-xs text-brand-mid-grey tabular-nums">
                    {formatFileSize(f.size)}
                  </span>
                </div>

                {f.error ? (
                  <p className="text-xs text-state-alert">{f.error}</p>
                ) : (
                  <div
                    className="h-1 w-full rounded-full bg-brand-border-grey overflow-hidden"
                    role="progressbar"
                    aria-valuenow={f.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${f.name} upload progress`}
                  >
                    <motion.div
                      className={cn(
                        'h-full rounded-full',
                        f.done ? 'bg-state-complete' : 'bg-brand-green'
                      )}
                      initial={{ width: '0%' }}
                      animate={{ width: `${f.progress}%` }}
                      transition={{ duration: 0.15, ease: 'linear' }}
                    />
                  </div>
                )}
              </motion.div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Thumbnail grid */}
      {existingUrls.length > 0 ? (
        <div className="mt-5">
          <p className="text-xs font-medium text-brand-mid-grey uppercase tracking-wide mb-3">
            {t('evidence.uploadedFiles')}
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <AnimatePresence>
              {thumbnails.map((item) => (
                <motion.div
                  key={item.path}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.18 }}
                  className="relative group rounded-xl border border-brand-border-grey bg-brand-light-grey overflow-hidden"
                >
                  {item.isImage ? (
                    <div className="flex items-center justify-center h-20 w-full">
                      {item.loadingSignedUrl ? (
                        <div className="h-full w-full animate-pulse bg-brand-border-grey" />
                      ) : item.signedUrl ? (
                        <img
                          src={item.signedUrl}
                          alt={item.fileName}
                          className="h-16 w-16 rounded-lg object-cover"
                          loading="lazy"
                          decoding="async"
                        />
                      ) : (
                        <FileIcon
                          mimeType="image/jpeg"
                          fileName={item.fileName}
                          className="size-8 text-brand-mid-grey"
                        />
                      )}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1.5 px-2 py-4">
                      <FileIcon
                        mimeType="application/pdf"
                        fileName={item.fileName}
                        className="size-8 text-brand-mid-grey"
                      />
                      <span
                        className="text-xs text-brand-mid-grey text-center truncate w-full px-1"
                        title={item.fileName}
                      >
                        {item.fileName}
                      </span>
                    </div>
                  )}

                  {/* Delete button — always visible on touch devices, hover-revealed on desktop */}
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(item.path)}
                    className={cn(
                      'absolute top-1.5 right-1.5 size-7 rounded-full',
                      'bg-brand-green/90 text-white flex items-center justify-center shadow-sm',
                      'opacity-100 sm:opacity-0 sm:group-hover:opacity-100 focus-visible:opacity-100',
                      'transition-opacity duration-150',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 focus-visible:ring-brand-near-black'
                    )}
                    aria-label={t('evidence.removeFile', { name: item.fileName })}
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
        </div>
      ) : (
        !uploading && (
          <EmptyState
            icon={<Camera className="size-8" />}
            title={t('evidence.noneTitle')}
            description={t('evidence.noneBody')}
          />
        )
      )}

      {/* Delete confirmation modal */}
      <ConfirmModal
        open={deleteTarget !== null}
        title={t('evidence.removeTitle')}
        description={t('evidence.removeBody')}
        confirmLabel={t('evidence.removeConfirm')}
        cancelLabel={t('evidence.removeKeep')}
        destructive
        loading={deleting}
        onConfirm={handleDeleteConfirm}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default EvidenceUpload;
