import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Download,
  Edit3,
  Eye,
  FileArchive,
  FileImage,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderPlus,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import { toast } from 'sonner';
import { apiRequest, ApiError, downloadAuthenticatedFile, requestScopedMediaUrl } from '../../../models/apiClient';
import { formatBytes, formatShortDate } from '../../../lib/utils';
import type { DocumentItem, FolderItem } from '../../../models/sora';
import { Button, ConfirmDialog, EmptyState, FieldLabel, Input, Modal, Select, Textarea } from '../ui/primitives';

function getFileIcon(ext: string) {
  const e = ext.toLowerCase();
  if (['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(e)) return FileImage;
  if (['xls', 'xlsx', 'csv'].includes(e)) return FileSpreadsheet;
  if (['zip', 'rar', '7z'].includes(e)) return FileArchive;
  return FileText;
}

export function DocumentsWorkspace({ subjectId }: { subjectId: number }) {
  const qc = useQueryClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFolder, setSelectedFolder] = useState<number | 'all'>('all');
  const [search, setSearch] = useState('');
  const [folderModal, setFolderModal] = useState(false);
  const [folderName, setFolderName] = useState('');
  const [uploadModal, setUploadModal] = useState(false);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadDisplayName, setUploadDisplayName] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadFolderId, setUploadFolderId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [editDoc, setEditDoc] = useState<DocumentItem | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocumentItem | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<number | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ type: 'doc' | 'folder'; id: number; name: string } | null>(null);

  useEffect(() => {
    let active = true;
    if (!previewDoc) {
      setPreviewUrl(null);
      return;
    }
    setPreviewUrl(null);
    requestScopedMediaUrl('document', previewDoc.id, { inline: true })
      .then((url) => {
        if (active) setPreviewUrl(url);
      })
      .catch((err) => {
        if (active) {
          toast.error(err instanceof ApiError ? err.message : 'Aperçu temporairement indisponible.');
          setPreviewDoc(null);
        }
      });
    return () => {
      active = false;
    };
  }, [previewDoc]);

  const { data, isLoading } = useQuery({
    queryKey: ['subject-documents', subjectId],
    queryFn: () =>
      apiRequest<{ folders: FolderItem[]; documents: DocumentItem[] }>(`/api/subjects/${subjectId}/documents`, {
        cacheKey: `docs-${subjectId}`,
      }),
  });

  const folders = data?.folders || [];
  const documents = data?.documents || [];

  const filteredDocs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents.filter((d) => {
      if (selectedFolder !== 'all' && d.folder_id !== selectedFolder) return false;
      if (!q) return true;
      return (
        d.display_name.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.extension.toLowerCase().includes(q)
      );
    });
  }, [documents, selectedFolder, search]);

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ['subject-documents', subjectId] });
    qc.invalidateQueries({ queryKey: ['subject-detail', subjectId] });
    qc.invalidateQueries({ queryKey: ['student-dashboard'] });
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest(`/api/subjects/${subjectId}/folders`, {
        method: 'POST',
        body: JSON.stringify({ name: folderName }),
      });
      setFolderName('');
      setFolderModal(false);
      toast.success('Dossier créé.');
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) {
      toast.error('Veuillez sélectionner un fichier.');
      return;
    }
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', uploadFile);
      form.append('display_name', uploadDisplayName.trim() || uploadFile.name);
      form.append('description', uploadDescription.trim());
      if (uploadFolderId) form.append('folder_id', uploadFolderId);

      await apiRequest(`/api/subjects/${subjectId}/documents`, {
        method: 'POST',
        body: form,
      });
      toast.success('Document téléversé avec succès.');
      setUploadModal(false);
      setUploadFile(null);
      setUploadDisplayName('');
      setUploadDescription('');
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Échec du téléversement.');
    } finally {
      setUploading(false);
    }
  };

  const handleEditSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editDoc) return;
    try {
      await apiRequest(`/api/documents/${editDoc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          display_name: editDoc.display_name,
          description: editDoc.description,
          folder_id: editDoc.folder_id,
        }),
      });
      toast.success('Document mis à jour.');
      setEditDoc(null);
      invalidate();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Erreur.');
    }
  };

  const toggleImportant = async (doc: DocumentItem) => {
    try {
      await apiRequest(`/api/documents/${doc.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ is_important: doc.is_important !== 1 }),
      });
      invalidate();
      qc.invalidateQueries({ queryKey: ['favorites'] });
    } catch {
      toast.error('Impossible de modifier le statut.');
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      const endpoint = deleteTarget.type === 'doc' ? `/api/documents/${deleteTarget.id}` : `/api/folders/${deleteTarget.id}`;
      await apiRequest(endpoint, { method: 'DELETE' });
      toast.success(deleteTarget.type === 'doc' ? 'Document supprimé.' : 'Dossier supprimé.');
      if (deleteTarget.type === 'folder' && selectedFolder === deleteTarget.id) setSelectedFolder('all');
      setDeleteTarget(null);
      invalidate();
    } catch {
      toast.error('Suppression impossible.');
    }
  };

  const canPreview = (ext: string) => ['pdf', 'png', 'jpg', 'jpeg', 'webp', 'gif', 'txt'].includes(ext.toLowerCase());

  const handleDownload = async (doc: DocumentItem) => {
    setDownloadingId(doc.id);
    try {
      await downloadAuthenticatedFile(`/api/documents/${doc.id}/download`, doc.display_name);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Téléchargement impossible.');
    } finally {
      setDownloadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="relative w-full sm:min-w-[200px] sm:max-w-md sm:flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Rechercher un document ou format (PDF, DOCX...)"
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={() => setFolderModal(true)} className="flex-1 sm:flex-none">
            <FolderPlus className="h-4 w-4" />
            Nouveau dossier
          </Button>
          <Button
            variant="primary"
            size="sm"
            className="flex-1 sm:flex-none"
            onClick={() => {
              setUploadFolderId(selectedFolder === 'all' ? '' : String(selectedFolder));
              setUploadModal(true);
            }}
          >
            <Upload className="h-4 w-4" />
            Téléverser
          </Button>
        </div>
      </div>

      {/* Folder Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setSelectedFolder('all')}
          className={`rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
            selectedFolder === 'all'
              ? 'bg-[#0B162C] text-white dark:bg-blue-600'
              : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-300'
          }`}
        >
          Tous ({documents.length})
        </button>
        {folders.map((folder) => (
          <div
            key={folder.id}
            className={`inline-flex items-center rounded-lg border text-xs font-medium ${
              selectedFolder === folder.id
                ? 'border-blue-600 bg-accent-soft text-accent'
                : 'border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-[#0D1526] dark:text-slate-300'
            }`}
          >
            <button
              type="button"
              onClick={() => setSelectedFolder(folder.id)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 cursor-pointer"
            >
              <Folder className="h-3.5 w-3.5" />
              {folder.name}
            </button>
            <button
              type="button"
              aria-label="Supprimer le dossier"
              onClick={() => setDeleteTarget({ type: 'folder', id: folder.id, name: folder.name })}
              className="pr-2 text-slate-400 hover:text-red-500 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        ))}
      </div>

      {/* Documents Library Grid */}
      {isLoading ? (
        <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-slate-800/50" />
      ) : filteredDocs.length === 0 ? (
        <EmptyState
          title="Aucun document dans ce dossier"
          description="Téléverse tes cours PDF, présentations PowerPoint, feuilles Excel, images ou archives ZIP."
          action={
            <Button variant="primary" size="sm" onClick={() => setUploadModal(true)}>
              <Upload className="h-4 w-4" />
              Ajouter mon premier document
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
          {filteredDocs.map((doc) => {
            const Icon = getFileIcon(doc.extension);
            return (
              <div
                key={doc.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0D1526]"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-accent dark:bg-slate-800">
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-display text-sm font-semibold text-slate-900 dark:text-white">
                          {doc.display_name}
                        </p>
                        <p className="font-mono text-[11px] uppercase tabular-nums text-slate-400">
                          .{doc.extension} · {formatBytes(doc.size_bytes)} · {formatShortDate(doc.created_at)}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      aria-label="Marquer comme important"
                      onClick={() => toggleImportant(doc)}
                      className="p-1 text-slate-400 hover:text-amber-500 cursor-pointer"
                    >
                      <Star className={`h-4 w-4 ${doc.is_important === 1 ? 'fill-amber-400 text-amber-400' : ''}`} />
                    </button>
                  </div>
                  {doc.description && (
                    <p className="mt-2.5 line-clamp-2 text-xs text-slate-500 dark:text-slate-400">{doc.description}</p>
                  )}
                </div>

                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 dark:border-slate-800">
                  <div className="flex flex-wrap items-center gap-1">
                    {canPreview(doc.extension) && (
                      <Button variant="ghost" size="sm" onClick={() => setPreviewDoc(doc)}>
                        <Eye className="h-3.5 w-3.5" />
                        Aperçu
                      </Button>
                    )}
                    <button
                      type="button"
                      disabled={downloadingId === doc.id}
                      onClick={() => void handleDownload(doc)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadingId === doc.id ? 'Préparation...' : 'Télécharger'}
                    </button>
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="Renommer"
                      onClick={() => setEditDoc(doc)}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label="Supprimer"
                      onClick={() => setDeleteTarget({ type: 'doc', id: doc.id, name: doc.display_name })}
                      className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload Modal */}
      <Modal
        open={uploadModal}
        onClose={() => setUploadModal(false)}
        title="Téléverser un document"
        description="Formats pris en charge : PDF, DOC, DOCX, XLS, XLSX, PPT, PPTX, TXT, Images, ZIP."
      >
        <form onSubmit={handleUpload} className="space-y-4">
          <div
            onClick={() => fileInputRef.current?.click()}
            className="flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/70 px-4 py-7 text-center transition-colors hover:border-blue-400 dark:border-slate-700 dark:bg-slate-900/40"
          >
            <Upload className="h-6 w-6 text-accent" />
            <p className="mt-2 text-sm font-medium text-slate-800 dark:text-slate-200">
              {uploadFile ? uploadFile.name : 'Cliquez pour sélectionner un fichier'}
            </p>
            {uploadFile && <p className="mt-0.5 font-mono text-xs text-slate-400">{formatBytes(uploadFile.size)}</p>}
            <input
              ref={fileInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] || null;
                setUploadFile(f);
                if (f && !uploadDisplayName) setUploadDisplayName(f.name);
              }}
            />
          </div>

          <div>
            <FieldLabel>Nom d’affichage</FieldLabel>
            <Input
              required
              value={uploadDisplayName}
              onChange={(e) => setUploadDisplayName(e.target.value)}
              placeholder="Cours Chapitre 3.pdf"
            />
          </div>
          <div>
            <FieldLabel optional>Dossier</FieldLabel>
            <Select value={uploadFolderId} onChange={(e) => setUploadFolderId(e.target.value)}>
              <option value="">Racine de la matière</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel optional>Description</FieldLabel>
            <Textarea
              rows={2}
              value={uploadDescription}
              onChange={(e) => setUploadDescription(e.target.value)}
              placeholder="Notes sur le contenu du fichier..."
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setUploadModal(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary" disabled={uploading}>
              {uploading ? 'Envoi en cours...' : 'Téléverser'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Folder Modal */}
      <Modal open={folderModal} onClose={() => setFolderModal(false)} title="Nouveau dossier" maxWidth="max-w-sm">
        <form onSubmit={handleCreateFolder} className="space-y-4">
          <div>
            <FieldLabel>Nom du dossier</FieldLabel>
            <Input required value={folderName} onChange={(e) => setFolderName(e.target.value)} placeholder="Annales, TD, Cours..." />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setFolderModal(false)}>
              Annuler
            </Button>
            <Button type="submit" variant="primary">
              Créer
            </Button>
          </div>
        </form>
      </Modal>

      {/* Rename / Edit Modal */}
      <Modal open={Boolean(editDoc)} onClose={() => setEditDoc(null)} title="Modifier le document">
        {editDoc && (
          <form onSubmit={handleEditSave} className="space-y-4">
            <div>
              <FieldLabel>Nom du document</FieldLabel>
              <Input
                required
                value={editDoc.display_name}
                onChange={(e) => setEditDoc({ ...editDoc, display_name: e.target.value })}
              />
            </div>
            <div>
              <FieldLabel optional>Dossier</FieldLabel>
              <Select
                value={editDoc.folder_id ? String(editDoc.folder_id) : ''}
                onChange={(e) => setEditDoc({ ...editDoc, folder_id: e.target.value ? Number(e.target.value) : null })}
              >
                <option value="">Racine de la matière</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <FieldLabel optional>Description</FieldLabel>
              <Textarea
                rows={2}
                value={editDoc.description}
                onChange={(e) => setEditDoc({ ...editDoc, description: e.target.value })}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setEditDoc(null)}>
                Annuler
              </Button>
              <Button type="submit" variant="primary">
                Enregistrer
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Inline Preview Modal */}
      <Modal
        open={Boolean(previewDoc)}
        onClose={() => setPreviewDoc(null)}
        title={previewDoc?.display_name || 'Aperçu'}
        maxWidth="max-w-4xl"
      >
        {previewDoc && (
          <div className="space-y-4">
            {!previewUrl ? (
              <div className="flex h-64 items-center justify-center rounded-lg border border-slate-200 text-xs text-slate-500 dark:border-slate-800">
                Préparation de l’aperçu sécurisé...
              </div>
            ) : ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(previewDoc.extension.toLowerCase()) ? (
              <img
                src={previewUrl}
                alt={previewDoc.display_name}
                referrerPolicy="no-referrer"
                className="mx-auto max-h-[70vh] rounded-lg object-contain"
              />
            ) : (
              <iframe
                title={previewDoc.display_name}
                src={previewUrl}
                sandbox="allow-same-origin"
                className="h-[68vh] w-full rounded-lg border border-slate-200 dark:border-slate-700"
              />
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Confirmer la suppression"
        message={`Voulez-vous vraiment supprimer « ${deleteTarget?.name || ''} » ?`}
      />
    </div>
  );
}
