// ULTRA+ Community 2.0 — Emoji, Reaction & Custom Pack Picker
// Integrates Unicode entertainment emojis + server-backed custom emoji/sticker packs.

import React, { useMemo, useState } from 'react';
import { PackagePlus, Search, Sparkles, X } from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';
import { useSocial } from '../../context/SocialContext';
import { socialApi, SocialCustomEmojiItem, SocialEmojiPack } from '../../services/socialApi';

const RECENT_KEY = 'ultra_social_recent_emojis_v1';

const UNICODE_CATEGORIES: { id: string; label: string; items: string[] }[] = [
  {
    id: 'cinema',
    label: 'Cinema & Entertainment',
    items: ['🎬', '🍿', '🎥', '🎞️', '🎭', '📺', '🎙️', '🎧', '🎟️', '⭐', '🌟', '🏆', '🥇', '🎮', '👾', '🎼']
  },
  {
    id: 'expressions',
    label: 'Reactions',
    items: ['🔥', '❤️', '😍', '🤯', '😭', '😂', '👏', '🙌', '🤩', '🥳', '🥹', '😤', '👀', '🤔', '🫡', '💯']
  },
  {
    id: 'vibes',
    label: 'Mood & Vibes',
    items: ['✨', '⚡', '💥', '💫', '🌙', '🌌', '🚀', '💎', '🖤', '💜', '💙', '💚', '🧡', '🥂', '☕', '📌']
  }
];

export interface PickedEmoji {
  key: string;
  insertText: string;
  isCustom: boolean;
  customEmojiUrl?: string | null;
}

interface SocialEmojiPickerProps {
  onSelect: (picked: PickedEmoji) => void;
  onClose?: () => void;
  mode?: 'insert' | 'reaction';
}

export const SocialEmojiPicker: React.FC<SocialEmojiPickerProps> = ({
  onSelect,
  onClose,
  mode = 'insert'
}) => {
  const { themeMode } = useTheme();
  const isLight = themeMode === 'white' || themeMode === 'pearl';
  const { emojiLibrary, refreshEmojiLibrary } = useSocial();

  const [tab, setTab] = useState<'unicode' | 'custom' | 'create'>('unicode');
  const [search, setSearch] = useState('');
  const [recent, setRecent] = useState<string[]>(() => {
    try {
      const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.slice(0, 12) : [];
    } catch {
      return [];
    }
  });

  // Pack creation state
  const [packName, setPackName] = useState('');
  const [packType, setPackType] = useState<'emoji' | 'sticker'>('emoji');
  const [packVisibility, setPackVisibility] = useState<'public' | 'private'>('public');
  const [creating, setCreating] = useState(false);
  const [packMsg, setPackMsg] = useState<string | null>(null);

  const rememberUnicode = (emoji: string) => {
    const next = [emoji, ...recent.filter((e) => e !== emoji)].slice(0, 12);
    setRecent(next);
    try {
      localStorage.setItem(RECENT_KEY, JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const allPacks = useMemo<SocialEmojiPack[]>(() => {
    if (!emojiLibrary) return [];
    const seen = new Set<string>();
    const combined: SocialEmojiPack[] = [];
    for (const p of [...emojiLibrary.myPacks, ...emojiLibrary.installedPacks, ...emojiLibrary.publicPacks]) {
      if (!seen.has(p.id)) {
        seen.add(p.id);
        combined.push(p);
      }
    }
    return combined;
  }, [emojiLibrary]);

  const filteredUnicodeCategories = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return UNICODE_CATEGORIES;
    return UNICODE_CATEGORIES.filter((c) => c.label.toLowerCase().includes(q));
  }, [search]);

  const filteredPacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return allPacks;
    return allPacks.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.emojis.some((e) => e.name.toLowerCase().includes(q) || e.shortcode.toLowerCase().includes(q))
    );
  }, [allPacks, search]);

  const handleToggleInstall = async (pack: SocialEmojiPack) => {
    try {
      await socialApi.toggleInstallEmojiPack(pack.id, !pack.isInstalled);
      await refreshEmojiLibrary();
    } catch {
      // ignore
    }
  };

  const handleCreatePack = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!packName.trim()) return;
    setCreating(true);
    setPackMsg(null);
    try {
      await socialApi.createCustomEmojiPack({
        name: packName.trim(),
        packType,
        visibility: packVisibility
      });
      setPackName('');
      setPackMsg('Pack created in library.');
      await refreshEmojiLibrary();
      setTab('custom');
    } catch (err: any) {
      setPackMsg(err?.message || 'Unable to create pack.');
    } finally {
      setCreating(false);
    }
  };

  const selectCustom = (item: SocialCustomEmojiItem) => {
    onSelect({
      key: `:${item.shortcode}:`,
      insertText: `:${item.shortcode}: `,
      isCustom: true,
      customEmojiUrl: item.assetUrl
    });
  };

  const panelCls = isLight
    ? 'bg-white border-black/15 text-black shadow-xl'
    : 'bg-[#0F141E] border-white/15 text-white shadow-2xl';
  const mutedCls = isLight ? 'text-black/60' : 'text-zinc-400';

  return (
    <div
      className={`w-72 sm:w-80 rounded-2xl border p-3 space-y-2.5 ${panelCls}`}
      role="dialog"
      aria-label="Emoji and sticker picker"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => setTab('unicode')}
            className={`px-2.5 py-1.5 rounded-lg cursor-pointer ${
              tab === 'unicode'
                ? isLight ? 'bg-black text-white font-semibold' : 'bg-white text-black font-semibold'
                : mutedCls
            }`}
          >
            Emojis
          </button>
          <button
            type="button"
            onClick={() => setTab('custom')}
            className={`px-2.5 py-1.5 rounded-lg cursor-pointer inline-flex items-center gap-1 ${
              tab === 'custom'
                ? isLight ? 'bg-black text-white font-semibold' : 'bg-white text-black font-semibold'
                : mutedCls
            }`}
          >
            <Sparkles className="w-3 h-3" />
            <span>Custom</span>
          </button>
          {mode === 'insert' && (
            <button
              type="button"
              onClick={() => setTab('create')}
              aria-label="Create custom emoji pack"
              className={`px-2 py-1.5 rounded-lg cursor-pointer ${
                tab === 'create'
                  ? isLight ? 'bg-black text-white font-semibold' : 'bg-white text-black font-semibold'
                  : mutedCls
              }`}
            >
              <PackagePlus className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close emoji picker"
            className="p-1.5 rounded-lg hover:bg-white/10 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {tab !== 'create' && (
        <div className="relative">
          <Search className={`w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 ${mutedCls}`} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={tab === 'unicode' ? 'Filter category...' : 'Search packs or shortcodes...'}
            className={`w-full rounded-lg pl-8 pr-2.5 py-1.5 text-xs border ${
              isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.04] border-white/15'
            }`}
          />
        </div>
      )}

      {tab === 'unicode' && (
        <div className="max-h-56 overflow-y-auto space-y-3 pr-0.5">
          {recent.length > 0 && !search && (
            <div>
              <p className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${mutedCls}`}>Recent</p>
              <div className="grid grid-cols-8 gap-1">
                {recent.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      rememberUnicode(em);
                      onSelect({ key: em, insertText: em, isCustom: false });
                    }}
                    className="h-8 rounded-lg flex items-center justify-center text-base hover:bg-white/10 cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filteredUnicodeCategories.map((cat) => (
            <div key={cat.id}>
              <p className={`text-[10px] font-semibold uppercase tracking-wider mb-1 ${mutedCls}`}>{cat.label}</p>
              <div className="grid grid-cols-8 gap-1">
                {cat.items.map((em) => (
                  <button
                    key={em}
                    type="button"
                    onClick={() => {
                      rememberUnicode(em);
                      onSelect({ key: em, insertText: em, isCustom: false });
                    }}
                    className="h-8 rounded-lg flex items-center justify-center text-base hover:bg-white/10 cursor-pointer"
                  >
                    {em}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'custom' && (
        <div className="max-h-56 overflow-y-auto space-y-3 pr-0.5">
          {!emojiLibrary?.available ? (
            <p className={`text-xs py-4 text-center ${mutedCls}`}>
              Custom emoji & sticker packs connect automatically when the shared emoji pack storage schema is active.
            </p>
          ) : filteredPacks.length === 0 ? (
            <p className={`text-xs py-4 text-center ${mutedCls}`}>
              No custom emoji packs found yet.
            </p>
          ) : (
            filteredPacks.map((pack) => (
              <div key={pack.id} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold truncate">{pack.name}</span>
                  <button
                    type="button"
                    onClick={() => handleToggleInstall(pack)}
                    className={`text-[10px] px-2 py-0.5 rounded border cursor-pointer ${
                      pack.isInstalled
                        ? isLight ? 'border-black/20 text-black/70' : 'border-white/25 text-zinc-300'
                        : isLight ? 'bg-black text-white border-black' : 'bg-white text-black border-white'
                    }`}
                  >
                    {pack.isInstalled ? 'Installed' : 'Install'}
                  </button>
                </div>
                {pack.emojis.length === 0 ? (
                  <p className={`text-[11px] ${mutedCls}`}>No items in this pack yet.</p>
                ) : (
                  <div className="grid grid-cols-6 gap-1">
                    {pack.emojis.map((em) => (
                      <button
                        key={em.id}
                        type="button"
                        title={`:${em.shortcode}:`}
                        onClick={() => selectCustom(em)}
                        className="h-9 rounded-lg flex items-center justify-center p-1 hover:bg-white/10 cursor-pointer"
                      >
                        <img src={em.assetUrl} alt={em.name} className="w-6 h-6 object-contain" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'create' && (
        <form onSubmit={handleCreatePack} className="space-y-2.5 text-xs">
          <p className={`text-[11px] ${mutedCls}`}>Create a reusable emoji or sticker pack for Community & Watch Party.</p>
          <input
            value={packName}
            onChange={(e) => setPackName(e.target.value)}
            maxLength={60}
            required
            placeholder="Pack name (e.g. Sci-Fi Reactions)"
            className={`w-full rounded-lg px-2.5 py-2 border ${
              isLight ? 'bg-neutral-50 border-black/15' : 'bg-white/[0.04] border-white/15'
            }`}
          />
          <div className="grid grid-cols-2 gap-2">
            <select
              value={packType}
              onChange={(e) => setPackType(e.target.value as any)}
              className={`rounded-lg px-2.5 py-2 border ${
                isLight ? 'bg-neutral-50 border-black/15' : 'bg-[#141821] border-white/15'
              }`}
            >
              <option value="emoji">Emojis</option>
              <option value="sticker">Stickers</option>
            </select>
            <select
              value={packVisibility}
              onChange={(e) => setPackVisibility(e.target.value as any)}
              className={`rounded-lg px-2.5 py-2 border ${
                isLight ? 'bg-neutral-50 border-black/15' : 'bg-[#141821] border-white/15'
              }`}
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
            </select>
          </div>
          {packMsg && <p className="text-[11px] text-emerald-400">{packMsg}</p>}
          <button
            type="submit"
            disabled={creating}
            className={`w-full min-h-[36px] rounded-lg font-semibold cursor-pointer ${
              isLight ? 'bg-black text-white' : 'bg-white text-black'
            }`}
          >
            {creating ? 'Creating...' : 'Create Pack'}
          </button>
        </form>
      )}
    </div>
  );
};
