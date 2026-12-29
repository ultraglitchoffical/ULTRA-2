// ULTRA+ Community 2.0 — Curated Lists, Collections & Collaborative Watchlists

import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  Film,
  FolderPlus,
  Layers,
  Lock,
  Plus,
  Trash2,
  UserPlus,
  X
} from 'lucide-react';
import { SocialCollection, SocialVisibility } from '../../types/social';
import { socialApi } from '../../services/socialApi';
import { COMMUNITY_BRAND, getContentRefDestination } from '../../config/communityBrand';
import { useTheme } from '../../context/ThemeContext';
import { SocialPostCard } from './SocialPostCard';

interface SocialCollectionsViewProps {
  currentUserId: string;
  onNavigate: (path: string) => void;
  initialCollectionId?: string | null;
}

export const SocialCollectionsView: React.FC<SocialCollectionsViewProps> = ({
  currentUserId,
  onNavigate,
  initialCollectionId
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';

  const [collections, setCollections] = useState<SocialCollection[]>([]);
  const [mineOnly, setMineOnly] = useState(false);
  const [selected, setSelected] = useState<SocialCollection | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create collection modal
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [visibility, setVisibility] = useState<SocialVisibility>('public');
  const [isCollaborative, setIsCollaborative] = useState(false);
  const [saving, setSaving] = useState(false);

  // Add item form
  const [refTitle, setRefTitle] = useState('');
  const [refId, setRefId] = useState('');
  const [refType, setRefType] = useState<'movie' | 'tv' | 'anime'>('movie');
  const [itemNote, setItemNote] = useState('');

  // Collaborator form
  const [collabHandle, setCollabHandle] = useState('');
  const [collabRole, setCollabRole] = useState<'editor' | 'viewer'>('editor');

  const loadList = useCallback(async () => {
    setLoading(true);
    try {
      const list = await socialApi.getCollections({ mine: mineOnly || undefined });
      setCollections(list);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to load collections.');
    } finally {
      setLoading(false);
    }
  }, [mineOnly]);

  const loadDetail = useCallback(async (collectionId: string) => {
    try {
      const col = await socialApi.getCollection(collectionId);
      setSelected(col);
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Unable to open collection.');
    }
  }, []);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  useEffect(() => {
    if (initialCollectionId) {
      void loadDetail(initialCollectionId);
    }
  }, [initialCollectionId, loadDetail]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    setSaving(true);
    setError(null);
    try {
      const created = await socialApi.createCollection({
        title: title.trim(),
        description: description.trim(),
        visibility,
        isCollaborative
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setIsCollaborative(false);
      await loadList();
      await loadDetail(created.id);
    } catch (err: any) {
      setError(err?.message || 'Unable to create collection.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    const tmdbId = Number(refId);
    if (!refTitle.trim() && !itemNote.trim()) return;
    setError(null);
    try {
      const updated = await socialApi.addCollectionItem(selected.id, {
        ...(refTitle.trim() && Number.isFinite(tmdbId) && tmdbId > 0
          ? { contentRef: { mediaType: refType, tmdbId, title: refTitle.trim() } }
          : {}),
        note: itemNote.trim()
      });
      setSelected(updated);
      setRefTitle('');
      setRefId('');
      setItemNote('');
      setNotice('Added to collection.');
      void loadList();
    } catch (err: any) {
      setError(err?.message || 'Unable to add item.');
    }
  };

  const handleRemoveItem = async (itemId: string) => {
    if (!selected) return;
    try {
      const updated = await socialApi.removeCollectionItem(selected.id, itemId);
      setSelected(updated);
      void loadList();
    } catch (err: any) {
      setError(err?.message || 'Unable to remove item.');
    }
  };

  const handleAddCollaborator = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !collabHandle.trim()) return;
    try {
      const prof = await socialApi.getProfile(collabHandle.replace(/^@/, '').trim());
      const updated = await socialApi.setCollectionCollaborator(selected.id, prof.userId, collabRole);
      setSelected(updated);
      setCollabHandle('');
      setNotice(`Added @${prof.handle} as ${collabRole}.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to add collaborator.');
    }
  };

  const handleDeleteCollection = async () => {
    if (!selected) return;
    try {
      await socialApi.deleteCollection(selected.id);
      setSelected(null);
      await loadList();
    } catch (err: any) {
      setError(err?.message || 'Unable to delete collection.');
    }
  };

  const cardCls = isLight
    ? 'bg-white border border-black/10 text-black'
    : 'bg-[#0C1018] border border-white/10 text-white';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';
  const inputCls = isLight
    ? 'rounded-xl px-3 py-2 text-xs border bg-neutral-50 border-black/15 text-black'
    : 'rounded-xl px-3 py-2 text-xs border bg-[#131824] border-white/15 text-white';
  const primaryBtnCls = isLight ? 'bg-black text-white hover:bg-neutral-800' : 'bg-white text-black hover:bg-zinc-200';

  if (selected) {
    const isOwner = selected.ownerId === currentUserId;
    const canEdit = Boolean(selected.viewerCanEdit || isOwner);
    const items = selected.items || [];
    const collaborators = selected.collaborators || [];

    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setSelected(null)}
          className={`inline-flex items-center gap-1.5 text-xs font-medium cursor-pointer ${mutedCls}`}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to collections</span>
        </button>

        <section className={`rounded-2xl p-5 sm:p-6 space-y-3 ${cardCls}`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                {selected.visibility === 'private' && <Lock className="w-4 h-4 opacity-70" />}
                <h2 className="text-xl font-bold tracking-tight">{selected.title}</h2>
              </div>
              <p className={`text-xs mt-1 tabular-nums ${mutedCls}`}>
                Curated by @{selected.owner.handle} · {selected.visibility} · {selected.itemCount} items
                {selected.isCollaborative ? ' · Collaborative' : ''}
              </p>
            </div>
            {isOwner && (
              <button
                type="button"
                onClick={() => void handleDeleteCollection()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs border border-rose-500/40 text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </button>
            )}
          </div>
          {selected.description && <p className="text-sm">{selected.description}</p>}
        </section>

        {error && <p className="text-xs text-rose-400">{error}</p>}
        {notice && <p className="text-xs text-emerald-400">{notice}</p>}

        {canEdit && (
          <form onSubmit={handleAddItem} className={`rounded-2xl p-4 sm:p-5 space-y-3 ${cardCls}`}>
            <p className="text-xs font-semibold uppercase tracking-wider">Add Title or Note to Collection</p>
            <div className="grid sm:grid-cols-3 gap-2">
              <select
                value={refType}
                onChange={(e) => setRefType(e.target.value as any)}
                aria-label="Media type"
                className={inputCls}
              >
                <option value="movie">Movie</option>
                <option value="tv">TV Series</option>
                <option value="anime">Anime</option>
              </select>
              <input
                value={refTitle}
                onChange={(e) => setRefTitle(e.target.value)}
                placeholder="Title name (optional)"
                className={inputCls}
              />
              <input
                value={refId}
                onChange={(e) => setRefId(e.target.value)}
                type="number"
                min={1}
                placeholder="TMDB ID (optional)"
                className={inputCls}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                value={itemNote}
                onChange={(e) => setItemNote(e.target.value)}
                maxLength={280}
                placeholder="Curator note (e.g., Must-watch cinematography)..."
                className={`flex-1 min-w-[200px] ${inputCls}`}
              />
              <button
                type="submit"
                className={`px-4 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
              >
                Add Entry
              </button>
            </div>
          </form>
        )}

        {isOwner && selected.isCollaborative && (
          <section className={`rounded-2xl p-4 sm:p-5 space-y-3 ${cardCls}`}>
            <p className="text-xs font-semibold uppercase tracking-wider">Collaborators ({collaborators.length})</p>
            <form onSubmit={handleAddCollaborator} className="flex flex-wrap gap-2">
              <input
                value={collabHandle}
                onChange={(e) => setCollabHandle(e.target.value)}
                placeholder="Add collaborator by @handle"
                className={`flex-1 min-w-[180px] ${inputCls}`}
              />
              <select
                value={collabRole}
                onChange={(e) => setCollabRole(e.target.value as 'editor' | 'viewer')}
                aria-label="Collaborator role"
                className={inputCls}
              >
                <option value="editor">Editor</option>
                <option value="viewer">Viewer</option>
              </select>
              <button
                type="submit"
                className={`inline-flex items-center gap-1.5 px-4 min-h-[38px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add</span>
              </button>
            </form>
            {collaborators.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {collaborators.map((c) => (
                  <div
                    key={c.userId}
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-white/15 text-xs"
                  >
                    <span>
                      @{c.profile.handle} · {c.role}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        void socialApi.removeCollectionCollaborator(selected.id, c.userId).then(setSelected)
                      }
                      aria-label="Remove collaborator"
                      className="text-rose-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="space-y-3">
          {items.length === 0 ? (
            <div className={`rounded-2xl p-8 text-center text-xs ${cardCls} ${mutedCls}`}>
              No items in this collection yet. Use "Collect" on any post or add a title above.
            </div>
          ) : (
            items.map((item) => (
              <div key={item.id} className={`rounded-2xl p-4 space-y-2.5 ${cardCls}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    {item.contentRef && (() => {
                      const dest = getContentRefDestination(item.contentRef.mediaType, item.contentRef.tmdbId);
                      return (
                        <div className="flex items-center gap-2 text-xs font-semibold">
                          <Film className="w-4 h-4 shrink-0" />
                          <span>
                            {item.contentRef.mediaType.toUpperCase()} · {item.contentRef.title}
                          </span>
                          {dest && (
                            <button
                              type="button"
                              onClick={() => {
                                if (dest.external) {
                                  window.location.href = dest.href;
                                } else {
                                  onNavigate(dest.href);
                                }
                              }}
                              className="underline cursor-pointer"
                            >
                              Open Title
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {item.note && <p className="text-xs mt-1">{item.note}</p>}
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={() => void handleRemoveItem(item.id)}
                      aria-label="Remove item"
                      className="p-1.5 rounded-lg hover:bg-rose-500/15 text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {item.post && (
                  <SocialPostCard
                    post={item.post}
                    currentUserId={currentUserId}
                    onNavigate={onNavigate}
                    onUpdated={() => void loadDetail(selected.id)}
                    onDeleted={() => void loadDetail(selected.id)}
                  />
                )}
              </div>
            ))
          )}
        </section>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight flex items-center gap-2">
            <Layers className="w-4 h-4" />
            <span>Curated Collections & Lists</span>
          </h2>
          <p className={`text-xs mt-0.5 ${mutedCls}`}>
            Save favorite discussions, build recommendation watchlists, or collaborate with friends.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen(true)}
          className={`inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-xl text-xs font-semibold cursor-pointer ${primaryBtnCls}`}
        >
          <FolderPlus className="w-4 h-4" />
          <span>New Collection</span>
        </button>
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMineOnly(false)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
            !mineOnly ? primaryBtnCls : isLight ? 'border-black/15' : 'border-white/15'
          }`}
        >
          Visible Collections
        </button>
        <button
          type="button"
          onClick={() => setMineOnly(true)}
          className={`px-3.5 py-1.5 rounded-xl text-xs font-medium border cursor-pointer ${
            mineOnly ? primaryBtnCls : isLight ? 'border-black/15' : 'border-white/15'
          }`}
        >
          My Collections
        </button>
      </div>

      {error && <p className="text-xs text-rose-400">{error}</p>}

      {loading ? (
        <div className="grid sm:grid-cols-2 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className={`h-28 rounded-2xl animate-pulse ${cardCls}`} />
          ))}
        </div>
      ) : collections.length === 0 ? (
        <div className={`rounded-2xl p-8 text-center text-xs ${cardCls} ${mutedCls}`}>
          No collections yet. Create a collection to organize your favorite films, anime, or saved posts.
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 gap-3.5">
          {collections.map((col) => (
            <button
              key={col.id}
              type="button"
              onClick={() => void loadDetail(col.id)}
              className={`rounded-2xl p-4 text-left space-y-2 transition-colors cursor-pointer ${cardCls} ${
                isLight ? 'hover:bg-black/[0.02]' : 'hover:bg-white/[0.03]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-bold truncate">{col.title}</p>
                {col.visibility === 'private' && <Lock className="w-3.5 h-3.5 opacity-60 shrink-0" />}
              </div>
              <p className={`text-[11px] tabular-nums ${mutedCls}`}>
                @{col.owner.handle} · {col.itemCount} items · {col.visibility}
                {col.isCollaborative ? ' · Collaborative' : ''}
              </p>
              {col.description && <p className={`text-xs line-clamp-2 ${mutedCls}`}>{col.description}</p>}
            </button>
          ))}
        </div>
      )}

      {createOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="Create collection"
        >
          <form onSubmit={handleCreate} className={`w-full max-w-md rounded-2xl p-5 sm:p-6 space-y-4 ${cardCls}`}>
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold">New Collection</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-2 rounded-lg hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              required
              maxLength={80}
              placeholder="Collection title (e.g., Top 10 Neo-Noir)"
              className={`w-full ${inputCls}`}
            />
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={400}
              placeholder="Short description..."
              className={`w-full ${inputCls}`}
            />
            <select
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as SocialVisibility)}
              aria-label="Collection visibility"
              className={`w-full ${inputCls}`}
            >
              <option value="public">Public</option>
              <option value="followers">Followers</option>
              <option value="private">Private</option>
            </select>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={isCollaborative}
                onChange={(e) => setIsCollaborative(e.target.checked)}
                className="w-4 h-4 accent-white"
              />
              <span>Collaborative list (allow invited editors to add/remove items)</span>
            </label>
            <button
              type="submit"
              disabled={saving || !title.trim()}
              className={`w-full min-h-[44px] rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-50 ${primaryBtnCls}`}
            >
              {saving ? 'Creating...' : 'Create Collection'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
