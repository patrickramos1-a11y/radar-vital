import { useState, useMemo, useRef } from 'react';
import { Users, Plus, Pencil, Trash2, Search, ChevronDown, X, Check, Camera, Loader2 } from '@/components/icones';
import { useCollaborators } from '@/hooks/useCollaborators';
import { generateCollaboratorInitials, generateCollaboratorColor } from '@/types/collaborator';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

const COLOR_PALETTE = [
  '#6366f1', '#ec4899', '#f97316', '#22c55e', '#8b5cf6',
  '#06b6d4', '#f43f5e', '#84cc16', '#0ea5e9', '#a855f7',
  '#ef4444', '#14b8a6', '#f59e0b', '#3b82f6', '#d946ef',
];

const ROLE_OPTIONS = [
  { value: 'admin', label: 'Admin' },
  { value: 'colaborador', label: 'Colaborador' },
];

export function CollaboratorManager() {
  const { collaborators, loading, addCollaborator, updateCollaborator, deleteCollaborator } = useCollaborators();
  const [showManager, setShowManager] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Form state
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(COLOR_PALETTE[0]);
  const [newRole, setNewRole] = useState('colaborador');

  // Edit state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editColor, setEditColor] = useState('');
  const [editRole, setEditRole] = useState('');

  const filtered = useMemo(() => {
    if (!searchFilter.trim()) return collaborators;
    const q = searchFilter.toLowerCase();
    return collaborators.filter(c => c.name.toLowerCase().includes(q));
  }, [collaborators, searchFilter]);

  const handleAdd = async () => {
    if (!newName.trim()) return;
    const initials = generateCollaboratorInitials(newName.trim());
    await addCollaborator(newName.trim(), newColor, initials, undefined, newRole);
    setNewName('');
    setNewColor(generateCollaboratorColor());
    setNewRole('colaborador');
  };

  const startEdit = (c: typeof collaborators[0]) => {
    setEditingId(c.id);
    setEditName(c.name);
    setEditColor(c.color);
    setEditRole(c.role);
  };

  const saveEdit = async () => {
    if (!editingId || !editName.trim()) return;
    const initials = generateCollaboratorInitials(editName.trim());
    const current = collaborators.find((c) => c.id === editingId);
    // Nome e papel só vão quando mudam: exigem administrador; a cor, não.
    await updateCollaborator(editingId, {
      ...(editName.trim() !== current?.name && { name: editName.trim() }),
      ...(editRole !== current?.role && { role: editRole }),
      color: editColor,
      initials,
    });
    setEditingId(null);
  };

  const cancelEdit = () => setEditingId(null);

  const handleDelete = async () => {
    if (!deleteConfirmId) return;
    await deleteCollaborator(deleteConfirmId);
    setDeleteConfirmId(null);
  };

  const toggleActive = async (c: typeof collaborators[0]) => {
    await updateCollaborator(c.id, { isActive: !c.isActive });
  };

  const [uploadingId, setUploadingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingUploadId, setPendingUploadId] = useState<string | null>(null);

  const triggerUpload = (id: string) => {
    setPendingUploadId(id);
    fileInputRef.current?.click();
  };

  const handlePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const id = pendingUploadId;
    e.target.value = '';
    if (!file || !id) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Formato inválido. Use JPG, PNG ou WEBP.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Arquivo muito grande (máx 5MB).');
      return;
    }
    setUploadingId(id);
    try {
      const ext = file.name.split('.').pop() || 'jpg';
      const path = `${id}/${Date.now()}.${ext}`;
      const { error: upErr } = await supabase.storage.from('collaborator-photos').upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data } = await supabase.storage.from('collaborator-photos').createSignedUrl(path, 60 * 60 * 24 * 365 * 5);
      const url = data?.signedUrl;
      if (!url) throw new Error('Não foi possível gerar a URL da foto.');
      await updateCollaborator(id, { photoUrl: url });
      toast.success('Foto atualizada');
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || 'Erro ao enviar foto');
    } finally {
      setUploadingId(null);
      setPendingUploadId(null);
    }
  };

  const removePhoto = async (id: string) => {
    await updateCollaborator(id, { photoUrl: null });
  };

  return (
    <>
      <div className="admin-card mb-6">
        <button
          type="button"
          onClick={() => setShowManager(!showManager)}
          className="flex items-center justify-between w-full"
        >
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-primary" />
            <h2 className="text-lg font-semibold text-foreground">
              Cadastro de Usuários ({collaborators.length})
            </h2>
          </div>
          <ChevronDown className={`w-5 h-5 text-muted-foreground transition-transform ${showManager ? 'rotate-180' : ''}`} />
        </button>

        {showManager && (
          <div className="mt-4 space-y-4">
            {/* Add form */}
            <div className="flex items-end gap-3 flex-wrap">
              <div className="flex-1 min-w-[200px]">
                <label className="admin-label">Nome</label>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAdd(); } }}
                  placeholder="Nome do colaborador"
                  className="admin-input"
                />
              </div>
              <div>
                <label className="admin-label">Perfil</label>
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="admin-input w-40"
                >
                  {ROLE_OPTIONS.map(r => (
                    <option key={r.value} value={r.value}>{r.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="admin-label">Cor</label>
                <div className="flex items-center gap-1.5">
                  {COLOR_PALETTE.map(color => (
                    <button
                      key={color}
                      type="button"
                      onClick={() => setNewColor(color)}
                      className={`w-6 h-6 rounded-full border-2 transition-all ${newColor === color ? 'border-foreground scale-110' : 'border-transparent'}`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
              <button
                type="button"
                onClick={handleAdd}
                disabled={!newName.trim()}
                className="admin-button-primary px-4 py-2 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              >
                <Plus className="w-4 h-4" />
                Adicionar
              </button>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="w-4 h-4 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder="Filtrar usuários..."
                className="admin-input pl-9"
              />
            </div>

            {/* Table */}
            {loading ? (
              <p className="text-sm text-muted-foreground">Carregando...</p>
            ) : (
              <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/50 border-b border-border">
                      <th className="px-3 py-2 text-left font-medium text-muted-foreground">Usuário</th>
                      <th className="px-3 py-2 text-left font-medium text-muted-foreground">Perfil</th>
                      <th className="px-3 py-2 text-center font-medium text-muted-foreground">Escopo</th>
                      <th className="px-3 py-2 text-center font-medium text-muted-foreground">Status</th>
                      <th className="px-3 py-2 text-right font-medium text-muted-foreground">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map(c => (
                      <tr key={c.id} className="border-b border-border/30 hover:bg-muted/30">
                        {editingId === c.id ? (
                          <>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-1">
                                  {COLOR_PALETTE.map(color => (
                                    <button
                                      key={color}
                                      type="button"
                                      onClick={() => setEditColor(color)}
                                      className={`w-5 h-5 rounded-full border-2 transition-all ${editColor === color ? 'border-foreground scale-110' : 'border-transparent'}`}
                                      style={{ backgroundColor: color }}
                                    />
                                  ))}
                                </div>
                                <input
                                  type="text"
                                  value={editName}
                                  onChange={(e) => setEditName(e.target.value)}
                                  className="admin-input py-1 text-sm flex-1"
                                  onKeyDown={(e) => { if (e.key === 'Enter') saveEdit(); if (e.key === 'Escape') cancelEdit(); }}
                                  autoFocus
                                />
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <select
                                value={editRole}
                                onChange={(e) => setEditRole(e.target.value)}
                                className="admin-input py-1 text-sm w-36"
                              >
                                {ROLE_OPTIONS.map(r => (
                                  <option key={r.value} value={r.value}>{r.label}</option>
                                ))}
                              </select>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <button
                                type="button"
                                onClick={() => updateCollaborator(c.id, { isCentralOnly: !c.isCentralOnly })}
                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium transition-colors ${
                                  c.isCentralOnly
                                    ? 'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25'
                                    : 'bg-muted text-muted-foreground hover:bg-muted/70'
                                }`}
                                title={c.isCentralOnly ? 'Aparece só na Central de Entregas' : 'Aparece no Painel e Central'}
                              >
                                {c.isCentralOnly ? 'Só Central' : 'Painel + Central'}
                              </button>
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button onClick={saveEdit} className="p-1 text-green-500 hover:text-green-600" title="Salvar">
                                  <Check className="w-4 h-4" />
                                </button>
                                <button onClick={cancelEdit} className="p-1 text-muted-foreground hover:text-foreground" title="Cancelar">
                                  <X className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="px-3 py-2">
                              <div className="flex items-center gap-2">
                                <div className="relative group shrink-0">
                                  {c.photoUrl ? (
                                    <img src={c.photoUrl} alt={c.name} className="w-9 h-9 rounded-full object-cover" />
                                  ) : (
                                    <div
                                      className="w-9 h-9 rounded-full flex items-center justify-center text-xs font-bold text-white"
                                      style={{ backgroundColor: c.color }}
                                    >
                                      {c.initials}
                                    </div>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => triggerUpload(c.id)}
                                    disabled={uploadingId === c.id}
                                    className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-primary text-primary-foreground flex items-center justify-center shadow ring-2 ring-background hover:scale-110 transition"
                                    title="Enviar foto"
                                  >
                                    {uploadingId === c.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3" />}
                                  </button>
                                </div>
                                <div className="flex flex-col">
                                  <span className="font-medium text-foreground">{c.name}</span>
                                  {c.photoUrl && (
                                    <button onClick={() => removePhoto(c.id)} className="text-[10px] text-muted-foreground hover:text-destructive text-left">
                                      remover foto
                                    </button>
                                  )}
                                </div>
                              </div>
                            </td>
                            <td className="px-3 py-2">
                              <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${
                                c.role === 'admin'
                                  ? 'bg-primary/10 text-primary'
                                  : 'bg-muted text-muted-foreground'
                              }`}>
                                {c.role === 'admin' ? 'Admin' : 'Colaborador'}
                              </span>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <button
                                onClick={() => updateCollaborator(c.id, { isCentralOnly: !c.isCentralOnly })}
                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium transition-colors ${
                                  c.isCentralOnly
                                    ? 'bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/25'
                                    : 'bg-muted text-muted-foreground hover:bg-muted/70'
                                }`}
                                title={c.isCentralOnly ? 'Aparece só na Central de Entregas' : 'Aparece no Painel e Central'}
                              >
                                {c.isCentralOnly ? 'Só Central' : 'Painel + Central'}
                              </button>
                            </td>
                            <td className="px-3 py-2 text-center">
                              <button
                                onClick={() => toggleActive(c)}
                                className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium transition-colors ${
                                  c.isActive
                                    ? 'bg-green-500/10 text-green-600 hover:bg-green-500/20'
                                    : 'bg-destructive/10 text-destructive hover:bg-destructive/20'
                                }`}
                              >
                                {c.isActive ? 'Ativo' : 'Inativo'}
                              </button>
                            </td>
                            <td className="px-3 py-2 text-right">
                              <div className="flex items-center justify-end gap-1">
                                <button
                                  onClick={() => startEdit(c)}
                                  className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                                  title="Editar"
                                >
                                  <Pencil className="w-4 h-4" />
                                </button>
                                <button
                                  onClick={() => setDeleteConfirmId(c.id)}
                                  className="p-1 text-muted-foreground hover:text-destructive transition-colors"
                                  title="Excluir"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </td>
                          </>
                        )}
                      </tr>
                    ))}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-4 text-center text-muted-foreground">
                          Nenhum usuário encontrado.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        onChange={handlePhotoChange}
        className="hidden"
      />

      <AlertDialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Excluir colaborador?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação não pode ser desfeita. O colaborador será removido permanentemente.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Excluir
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
