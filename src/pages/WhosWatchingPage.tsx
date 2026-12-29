// ULTRA+ Who's Watching — Redesigned Cinema Profile Selector
// Preserves 100% of existing profile persistence, Supabase sync, avatar storage, Kids mode, parental controls & PIN flows.

import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion, AnimatePresence } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ProfileAvatar } from '../components/profile/ProfileAvatar';
import { AvatarCropModal } from '../components/profile/AvatarCropModal';
import { AvatarPickerSection } from '../components/profile/AvatarPickerSection';
import { UltraPlusLogo } from '../components/ui/UltraPlusLogo';
import { UserProfile, ProfileAgeType, UltraAgeBand } from '../types/index';
import { SUPPORTED_RATING_REGIONS, ULTRA_BAND_METADATA } from '../services/classification/regionMappings';
import { profileToAgePolicy } from '../services/classification/classificationEngine';
import {
  Plus,
  Pencil,
  Check,
  Lock,
  Shield,
  Trash2,
  X,
  LogOut,
  AlertCircle,
  Sparkles,
  UserRound,
  ShieldCheck
} from 'lucide-react';
import { PRESET_AVATARS, ACCENT_COLOR_OPTIONS } from '../utils/profileCustomization';
import { useArrowNavigation } from '../hooks/useArrowNavigation';
import { deleteProfileAvatarByUrl } from '../services/profileAvatarStorageService';

interface WhosWatchingPageProps {
  onNavigate: (path: string) => void;
}

type ProfileModalTab = 'identity' | 'safety';

/**
 * Returns a balanced responsive CSS grid column layout tailored to the visible slot count
 * so rows stay intentional and avoid lonely single orphan cards on tablet and desktop.
 */
function getBalancedGridClass(slotCount: number): string {
  if (slotCount <= 1) return 'grid-cols-1 max-w-[220px]';
  if (slotCount === 2) return 'grid-cols-2 max-w-[420px]';
  if (slotCount === 3) return 'grid-cols-2 sm:grid-cols-3 max-w-[640px]';
  if (slotCount === 4) return 'grid-cols-2 sm:grid-cols-4 max-w-[820px]';
  if (slotCount === 5) return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 max-w-[1000px]';
  if (slotCount === 6) return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 max-w-[1160px]';
  // 6 profiles + Add slot (if ever >6)
  return 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 max-w-[860px]';
}

export const WhosWatchingPage: React.FC<WhosWatchingPageProps> = ({ onNavigate }) => {
  const {
    user,
    profiles,
    activeProfile,
    selectProfileForSession,
    createNewProfile,
    updateUserProfile,
    deleteUserProfile,
    setProfileParentalPin,
    removeProfileParentalPin,
    signOutUser
  } = useAuth();
  const { showToast } = useToast();

  const [isManageMode, setIsManageMode] = useState(false);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(null);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [confirmSignOut, setConfirmSignOut] = useState(false);
  const [rememberProfile, setRememberProfile] = useState<boolean>(() => {
    try {
      return localStorage.getItem('ultra_remember_profile_device') === 'true';
    } catch {
      return false;
    }
  });

  // Edit Profile Modal State
  const [editingProfile, setEditingProfile] = useState<UserProfile | null>(null);
  const [editTab, setEditTab] = useState<ProfileModalTab>('identity');
  const [editName, setEditName] = useState('');
  const [editIsKids, setEditIsKids] = useState(false);
  const [editAgeBand, setEditAgeBand] = useState<UltraAgeBand>('18+');
  const [editProfileType, setEditProfileType] = useState<ProfileAgeType>('adult');
  const [editRatingRegion, setEditRatingRegion] = useState('US');
  const [editAccentColor, setEditAccentColor] = useState('#3B82F6');
  const [editAvatarType, setEditAvatarType] = useState<'initials' | 'preset' | 'custom'>('preset');
  const [editPresetAvatar, setEditPresetAvatar] = useState(PRESET_AVATARS[0].id);
  const [editCustomAvatarUrl, setEditCustomAvatarUrl] = useState<string | null>(null);
  const [editPin, setEditPin] = useState('');
  const [editCurrentPin, setEditCurrentPin] = useState('');
  const [editIsLocked, setEditIsLocked] = useState(false);
  const [confirmDeleteEdit, setConfirmDeleteEdit] = useState(false);
  const [isSubmittingEdit, setIsSubmittingEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const editSubmitLockRef = useRef(false);
  const editSessionUploadedUrlRef = useRef<string | null>(null);

  // Create Profile Modal State
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createTab, setCreateTab] = useState<ProfileModalTab>('identity');
  const [newProfileName, setNewProfileName] = useState('');
  const [newIsKids, setNewIsKids] = useState(false);
  const [newAgeBand, setNewAgeBand] = useState<UltraAgeBand>('18+');
  const [newRatingRegion, setNewRatingRegion] = useState('US');
  const [newAccentColor, setNewAccentColor] = useState('#3B82F6');
  const [newAvatarType, setNewAvatarType] = useState<'initials' | 'preset' | 'custom'>('preset');
  const [newPresetAvatar, setNewPresetAvatar] = useState(PRESET_AVATARS[0].id);
  const [newCustomAvatarUrl, setNewCustomAvatarUrl] = useState<string | null>(null);
  const [newPin, setNewPin] = useState('');
  const [isSubmittingCreate, setIsSubmittingCreate] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const createSubmitLockRef = useRef(false);

  // Shared Crop Modal Target
  const [cropTarget, setCropTarget] = useState<'create' | 'edit' | null>(null);

  // PIN Verification Modal State
  const [pinPromptProfile, setPinPromptProfile] = useState<UserProfile | null>(null);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState(false);

  const shouldReduceMotion = useReducedMotion();
  const canAddProfile = profiles.length < 6;
  const totalSlots = profiles.length + (canAddProfile ? 1 : 0);

  const profileGridNav = useArrowNavigation<HTMLDivElement>({
    orientation: 'grid',
    loop: true,
    itemCount: totalSlots,
    disabled: isTransitioning || Boolean(editingProfile) || isCreateOpen || Boolean(pinPromptProfile)
  });

  useEffect(() => {
    document.title = "Who's Watching? — ULTRA+";
  }, []);

  useEffect(() => {
    if (!confirmSignOut) return;
    const timer = setTimeout(() => setConfirmSignOut(false), 4500);
    return () => clearTimeout(timer);
  }, [confirmSignOut]);

  const handleProfileClick = (profile: UserProfile) => {
    if (isManageMode) {
      openEditModal(profile);
      return;
    }

    if (profile.hasPin || profile.isLocked) {
      setPinPromptProfile(profile);
      setEnteredPin('');
      setPinError(false);
      return;
    }

    void proceedWithProfile(profile);
  };

  const proceedWithProfile = async (profile: UserProfile, pin?: string): Promise<boolean> => {
    setSelectedProfileId(profile.id);
    setIsTransitioning(true);

    try {
      const success = await selectProfileForSession(profile.id, pin);
      if (success) {
        try {
          if (rememberProfile) {
            localStorage.setItem('ultra_remember_profile_device', 'true');
            localStorage.setItem('ultra_remembered_profile_id', profile.id);
          } else {
            localStorage.removeItem('ultra_remember_profile_device');
            localStorage.removeItem('ultra_remembered_profile_id');
          }
        } catch {}

        let targetDestination = '/';
        try {
          const intended = sessionStorage.getItem('ultra_intended_destination');
          if (
            intended &&
            intended !== '/signin' &&
            intended !== '/signup' &&
            intended !== '/profiles' &&
            intended !== '/whos-watching'
          ) {
            targetDestination = intended;
            sessionStorage.removeItem('ultra_intended_destination');
          }
        } catch {}

        setTimeout(() => {
          onNavigate(targetDestination);
        }, shouldReduceMotion ? 80 : 220);
        return true;
      } else {
        setIsTransitioning(false);
        setSelectedProfileId(null);
        return false;
      }
    } catch {
      setIsTransitioning(false);
      setSelectedProfileId(null);
      return false;
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pinPromptProfile) return;

    const cleanPin = enteredPin.trim();
    if (!/^\d{4,8}$/.test(cleanPin)) {
      setPinError(true);
      return;
    }

    const target = pinPromptProfile;
    const ok = await proceedWithProfile(target, cleanPin);
    if (ok) {
      setPinPromptProfile(null);
    } else {
      setPinError(true);
    }
  };

  const openEditModal = (profile: UserProfile) => {
    const resolvedType =
      profile.avatarType ||
      (profile.customAvatarUrl
        ? 'custom'
        : profile.presetAvatarId
        ? 'preset'
        : 'initials');
    const policy = profileToAgePolicy(profile, false);

    setEditingProfile(profile);
    setEditTab('identity');
    setEditName(profile.displayName || profile.name || '');
    setEditIsKids(policy.isKids);
    setEditAgeBand(policy.maxAgeBand);
    setEditProfileType(policy.profileType);
    setEditRatingRegion(policy.ratingRegion);
    setEditAccentColor(profile.accentColor || '#3B82F6');
    setEditAvatarType(resolvedType);
    setEditPresetAvatar(profile.presetAvatarId || PRESET_AVATARS[0].id);
    setEditCustomAvatarUrl(profile.customAvatarUrl || null);
    setEditPin('');
    setEditCurrentPin('');
    setEditIsLocked(Boolean(profile.hasPin || profile.isLocked));
    setConfirmDeleteEdit(false);
    setEditError(null);
    editSessionUploadedUrlRef.current = null;
  };

  const closeEditModal = () => {
    if (isSubmittingEdit) return;
    if (editSessionUploadedUrlRef.current && user?.id) {
      void deleteProfileAvatarByUrl(editSessionUploadedUrlRef.current, user.id);
      editSessionUploadedUrlRef.current = null;
    }
    setEditingProfile(null);
    setConfirmDeleteEdit(false);
    setEditError(null);
  };

  const openCreateModal = () => {
    setCreateTab('identity');
    setNewProfileName('');
    setNewIsKids(false);
    setNewAgeBand('18+');
    setNewRatingRegion('US');
    setNewAccentColor('#3B82F6');
    setNewAvatarType('preset');
    setNewPresetAvatar(PRESET_AVATARS[profiles.length % PRESET_AVATARS.length]?.id || PRESET_AVATARS[0].id);
    setNewCustomAvatarUrl(null);
    setNewPin('');
    setCreateError(null);
    setIsCreateOpen(true);
  };

  const closeCreateModal = () => {
    if (isSubmittingCreate) return;
    if (newCustomAvatarUrl && user?.id) {
      void deleteProfileAvatarByUrl(newCustomAvatarUrl, user.id);
    }
    setIsCreateOpen(false);
    setCreateError(null);
    setNewCustomAvatarUrl(null);
  };

  // Close topmost modal cleanly on Escape (never while uploading/cropping or submitting)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || cropTarget !== null) return;
      if (pinPromptProfile) {
        setPinPromptProfile(null);
      } else if (editingProfile && !isSubmittingEdit) {
        closeEditModal();
      } else if (isCreateOpen && !isSubmittingCreate) {
        closeCreateModal();
      } else if (isManageMode) {
        setIsManageMode(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (editSubmitLockRef.current || isSubmittingEdit) return;
    setEditError(null);

    if (!editName.trim()) {
      const msg = 'Please enter a profile name.';
      setEditTab('identity');
      setEditError(msg);
      showToast(msg, 'error');
      return;
    }
    if (!editingProfile) return;

    const hadExistingPin = Boolean(editingProfile.hasPin || editingProfile.isLocked);
    if (editIsLocked && !hadExistingPin && !/^\d{4,8}$/.test(editPin)) {
      const msg = 'Enter a 4 to 8 digit PIN to enable profile lock.';
      setEditTab('safety');
      setEditError(msg);
      showToast(msg, 'error');
      return;
    }
    if (!editIsLocked && hadExistingPin && !/^\d{4,8}$/.test(editCurrentPin)) {
      const msg = 'Enter the current PIN to disable profile lock.';
      setEditTab('safety');
      setEditError(msg);
      showToast(msg, 'error');
      return;
    }
    if (editIsLocked && editPin && !/^\d{4,8}$/.test(editPin)) {
      const msg = 'New PIN must be 4 to 8 numeric digits.';
      setEditTab('safety');
      setEditError(msg);
      showToast(msg, 'error');
      return;
    }

    editSubmitLockRef.current = true;
    setIsSubmittingEdit(true);
    try {
      const nextCustomUrl = editAvatarType === 'custom' ? editCustomAvatarUrl : null;
      const updates: Partial<UserProfile> = {
        name: editName.trim(),
        displayName: editName.trim(),
        isKids: editIsKids,
        kidsModeLocked: editIsKids,
        profileType: editProfileType,
        ageBand: editAgeBand,
        ratingRegion: editRatingRegion,
        accentColor: editAccentColor,
        avatarType: editAvatarType,
        presetAvatarId: editAvatarType === 'preset' ? editPresetAvatar : undefined,
        customAvatarUrl: nextCustomUrl,
        avatar:
          editAvatarType === 'custom'
            ? nextCustomUrl || ''
            : editAvatarType === 'preset'
            ? editPresetAvatar
            : '',
        isLocked: editIsLocked
      };

      const saved = await updateUserProfile(editingProfile.id, updates, {
        parentalPin: editCurrentPin.trim() || undefined
      });
      if (saved) {
        if (editIsLocked && /^\d{4,8}$/.test(editPin)) {
          await setProfileParentalPin({
            profileId: editingProfile.id,
            newPin: editPin,
            currentPin: editCurrentPin.trim() || undefined
          });
        } else if (!editIsLocked && hadExistingPin && /^\d{4,8}$/.test(editCurrentPin)) {
          await removeProfileParentalPin({
            profileId: editingProfile.id,
            currentPin: editCurrentPin.trim()
          });
        }

        if (editSessionUploadedUrlRef.current && editSessionUploadedUrlRef.current !== nextCustomUrl && user?.id) {
          void deleteProfileAvatarByUrl(editSessionUploadedUrlRef.current, user.id);
        }
        editSessionUploadedUrlRef.current = null;
        setEditingProfile(null);
        setConfirmDeleteEdit(false);
        setEditError(null);
      } else {
        setEditError('Changes could not be saved. Verify your current PIN (if loosening restrictions) and connection, then try again.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to update profile.';
      setEditError(msg);
      showToast(msg, 'error');
    } finally {
      editSubmitLockRef.current = false;
      setIsSubmittingEdit(false);
    }
  };

  const handleDeleteProfile = async () => {
    if (!editingProfile || editSubmitLockRef.current || isSubmittingEdit) return;
    setEditError(null);

    if (profiles.length <= 1) {
      const msg = 'You must keep at least one profile on your account.';
      setEditError(msg);
      showToast(msg, 'error');
      return;
    }

    if (!confirmDeleteEdit) {
      setConfirmDeleteEdit(true);
      return;
    }

    editSubmitLockRef.current = true;
    setIsSubmittingEdit(true);
    try {
      const deleted = await deleteUserProfile(editingProfile.id);
      if (deleted) {
        if (editSessionUploadedUrlRef.current && user?.id) {
          void deleteProfileAvatarByUrl(editSessionUploadedUrlRef.current, user.id);
          editSessionUploadedUrlRef.current = null;
        }
        setEditingProfile(null);
      } else {
        setEditError('Could not delete this profile. Please verify your session and try again.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to delete profile.';
      setEditError(msg);
      showToast(msg, 'error');
    } finally {
      editSubmitLockRef.current = false;
      setIsSubmittingEdit(false);
      setConfirmDeleteEdit(false);
    }
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (createSubmitLockRef.current || isSubmittingCreate) return;
    setCreateError(null);

    const trimmedName = newProfileName.trim();
    if (!trimmedName) {
      const msg = 'Please enter a profile name.';
      setCreateTab('identity');
      setCreateError(msg);
      showToast(msg, 'error');
      return;
    }

    if (profiles.length >= 6) {
      const msg = 'Maximum of 6 profiles reached for this account.';
      setCreateError(msg);
      showToast(msg, 'error');
      return;
    }

    if (newPin && !/^\d{4,8}$/.test(newPin)) {
      const msg = 'PIN must be 4 to 8 numeric digits.';
      setCreateTab('safety');
      setCreateError(msg);
      showToast(msg, 'error');
      return;
    }

    createSubmitLockRef.current = true;
    setIsSubmittingCreate(true);
    try {
      const resolvedCustom = newAvatarType === 'custom' ? newCustomAvatarUrl : null;
      const created = await createNewProfile(
        trimmedName,
        newIsKids,
        resolvedCustom || undefined,
        newPin || undefined,
        {
          avatarType: newAvatarType,
          presetAvatarId: newPresetAvatar,
          customAvatarUrl: resolvedCustom,
          accentColor: newAccentColor,
          ageBand: newAgeBand,
          ratingRegion: newRatingRegion,
          profileType: newIsKids ? 'child' : newAgeBand === '18+' ? 'adult' : 'teen'
        }
      );

      if (created) {
        if (newCustomAvatarUrl && newCustomAvatarUrl !== resolvedCustom && user?.id) {
          void deleteProfileAvatarByUrl(newCustomAvatarUrl, user.id);
        }
        setIsCreateOpen(false);
        setCreateError(null);
        setNewProfileName('');
        setNewIsKids(false);
        setNewCustomAvatarUrl(null);
        setNewPin('');
      } else {
        setCreateError('Profile could not be saved. Please try again.');
      }
    } catch (err: any) {
      const msg = err?.message || 'Failed to create profile.';
      setCreateError(msg);
      showToast(msg, 'error');
    } finally {
      createSubmitLockRef.current = false;
      setIsSubmittingCreate(false);
    }
  };

  const editPreviewProfile: UserProfile | null = editingProfile
    ? {
        ...editingProfile,
        name: editName || editingProfile.name,
        displayName: editName || editingProfile.displayName,
        accentColor: editAccentColor,
        avatarType: editAvatarType,
        presetAvatarId: editPresetAvatar,
        customAvatarUrl: editCustomAvatarUrl
      }
    : null;

  const createPreviewProfile: UserProfile = {
    id: 'preview_new',
    name: newProfileName || 'New Profile',
    displayName: newProfileName || 'New Profile',
    avatar: '',
    avatarType: newAvatarType,
    presetAvatarId: newPresetAvatar,
    customAvatarUrl: newCustomAvatarUrl,
    accentColor: newAccentColor,
    isKids: newIsKids,
    favoriteGenres: [],
    createdAt: new Date().toISOString()
  };

  return (
    <div className="relative min-h-[100dvh] w-full bg-[#050608] text-white flex flex-col justify-between overflow-x-hidden select-none">
      {/* Restrained Cinematic Stage Backdrop */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0"
        style={{
          background:
            'radial-gradient(ellipse 75% 55% at 50% 42%, rgba(255,255,255,0.045) 0%, rgba(16,20,30,0.22) 48%, rgba(5,6,8,1) 100%)'
        }}
      />

      {/* Minimal Header — ULTRA+ Brand + Discreet Sign Out */}
      <header
        data-tv-zone="profiles-header"
        className="relative z-10 w-full max-w-7xl mx-auto px-5 sm:px-8 lg:px-12 pt-5 sm:pt-7 pb-3 flex items-center justify-between gap-4"
      >
        <div className="flex items-center min-w-0">
          <UltraPlusLogo size="md" forceMode="dark" />
        </div>

        {user && (
          <div className="flex items-center gap-2 shrink-0">
            {confirmSignOut ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void signOutUser();
                    onNavigate('/');
                  }}
                  className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-300"
                >
                  Confirm Sign Out
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmSignOut(false)}
                  className="min-h-[44px] sm:min-h-[40px] px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 hover:text-white text-xs font-medium transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmSignOut(true)}
                className="min-h-[44px] sm:min-h-[40px] px-3.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/[0.07] border border-white/[0.09] hover:border-white/20 text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        )}
      </header>

      {/* Center Stage */}
      <main className="relative z-10 w-full flex-1 flex flex-col items-center justify-center px-5 sm:px-8 lg:px-12 py-6 sm:py-10">
        {/* Heading */}
        <motion.div
          initial={shouldReduceMotion ? false : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="text-center space-y-2.5 mb-8 sm:mb-12 lg:mb-14 max-w-xl"
        >
          <h1
            className="text-3xl sm:text-4xl lg:text-[46px] font-semibold tracking-[-0.025em] text-white leading-[1.1]"
            style={{ textWrap: 'balance' }}
          >
            {isManageMode ? 'Manage Profiles' : "Who's Watching?"}
          </h1>
          <p className="text-sm sm:text-[15px] text-slate-400 leading-relaxed">
            {isManageMode
              ? 'Choose a profile to update its avatar, safety band, or PIN lock.'
              : 'Pick your profile to load your watchlist, playback history, and age controls.'}
          </p>
        </motion.div>

        {/* Balanced Responsive Profile Grid */}
        <div
          ref={profileGridNav.containerRef}
          {...profileGridNav.containerProps}
          data-tv-group="grid"
          className={`w-full mx-auto grid gap-x-5 gap-y-7 sm:gap-x-7 sm:gap-y-9 justify-items-center ${getBalancedGridClass(totalSlots)}`}
          role="list"
          aria-label="User profiles"
        >
          {profiles.map((profile, index) => {
            const isLaunching = selectedProfileId === profile.id;
            const isFaded = isTransitioning && !isLaunching;
            const isCurrentActive = activeProfile?.id === profile.id;
            const profileAccent = profile.accentColor || '#3B82F6';
            const policy = profileToAgePolicy(profile, false);
            const isLocked = Boolean(profile.hasPin || profile.isLocked);
            const canInteract = !isTransitioning;
            const itemDisabled = isTransitioning && !isLaunching;
            const { tabIndex, onKeyDown, ...arrowAttrs } = profileGridNav.getItemProps(index, {
              disabled: itemDisabled
            });

            return (
              <motion.button
                key={profile.id}
                {...arrowAttrs}
                data-tv-grid-item="true"
                role="listitem"
                tabIndex={tabIndex}
                onKeyDown={onKeyDown}
                type="button"
                onClick={() => canInteract && handleProfileClick(profile)}
                disabled={itemDisabled}
                aria-label={`${profile.displayName || profile.name}${profile.isKids ? ', Kids profile' : ''}${isLocked ? ', PIN locked' : ''}${isCurrentActive ? ', currently active' : ''}`}
                initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
                animate={{
                  opacity: isFaded ? 0.22 : 1,
                  y: 0,
                  scale: isLaunching
                    ? shouldReduceMotion
                      ? 1
                      : 1.04
                    : isFaded
                    ? shouldReduceMotion
                      ? 1
                      : 0.96
                    : 1
                }}
                whileHover={canInteract && !shouldReduceMotion ? 'hover' : undefined}
                whileTap={canInteract && !shouldReduceMotion ? { scale: 0.97 } : undefined}
                transition={{
                  opacity: { duration: 0.24, delay: index * 0.03 },
                  y: { duration: 0.28, delay: index * 0.03, ease: [0.22, 1, 0.36, 1] },
                  scale: { type: 'spring', stiffness: 360, damping: 28 }
                }}
                className="group w-full max-w-[168px] flex flex-col items-center text-center rounded-2xl p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
              >
                {/* Avatar Stage — consistent 1:1 aspect ratio, zero clipping/distortion */}
                <motion.div
                  className="relative w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 lg:w-[136px] lg:h-[136px]"
                  variants={{
                    hover: {
                      y: -4,
                      scale: 1.03,
                      transition: { type: 'spring', stiffness: 380, damping: 24, mass: 0.75 }
                    }
                  }}
                >
                  {/* Subtle accent aura strictly on hover/focus (compositor opacity/transform) */}
                  {!isManageMode && (
                    <motion.div
                      aria-hidden="true"
                      className="pointer-events-none absolute -inset-2 rounded-full blur-2xl"
                      style={{ backgroundColor: profileAccent }}
                      initial={{ opacity: 0, scale: 0.92 }}
                      variants={{
                        hover: {
                          opacity: 0.2,
                          scale: 1.04,
                          transition: { duration: 0.22, ease: 'easeOut' }
                        }
                      }}
                    />
                  )}

                  <div
                    className={`relative w-full h-full aspect-square rounded-full p-[3px] transition-[box-shadow,background-color] duration-200 ${
                      isLaunching
                        ? 'ring-2 ring-white shadow-[0_12px_36px_-6px_rgba(255,255,255,0.28)]'
                        : isManageMode
                        ? 'ring-1 ring-white/40 group-hover:ring-2 group-hover:ring-white'
                        : isCurrentActive
                        ? 'ring-2 ring-white/60 group-hover:ring-white shadow-[0_10px_30px_-10px_rgba(0,0,0,0.85)]'
                        : 'ring-1 ring-white/[0.14] group-hover:ring-2 group-hover:ring-white/90 shadow-[0_10px_28px_-12px_rgba(0,0,0,0.85)]'
                    }`}
                  >
                    <ProfileAvatar
                      profile={profile}
                      size="2xl"
                      showFrame={false}
                      className="!w-full !h-full"
                    />

                    {/* Refined Manage Mode Scrim */}
                    {isManageMode && (
                      <div className="absolute inset-[3px] rounded-full bg-black/58 backdrop-blur-[2px] flex items-center justify-center transition-opacity group-hover:bg-black/48">
                        <div className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                          <Pencil className="w-4 h-4" />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Quiet Lock Corner Indicator */}
                  {isLocked && !isManageMode && (
                    <span
                      className="absolute bottom-0.5 right-0.5 w-7 h-7 rounded-full bg-[#0C0F16] ring-2 ring-[#050608] border border-white/15 flex items-center justify-center text-slate-200 shadow-lg"
                      title="PIN locked"
                    >
                      <Lock className="w-3.5 h-3.5" />
                    </span>
                  )}

                  {/* Subtle Kids Corner Icon */}
                  {profile.isKids && !isManageMode && !isLocked && (
                    <span
                      className="absolute bottom-0.5 right-0.5 w-7 h-7 rounded-full bg-[#0C0F16] ring-2 ring-[#050608] border border-amber-400/35 flex items-center justify-center text-amber-300 shadow-lg"
                      title="Kids profile"
                    >
                      <Shield className="w-3.5 h-3.5" />
                    </span>
                  )}
                </motion.div>

                {/* Name & Restrained Metadata Line */}
                <div className="mt-3.5 w-full space-y-1 min-w-0">
                  <span
                    className={`block text-sm sm:text-[15px] font-semibold tracking-tight truncate transition-colors duration-200 ${
                      isLaunching || isCurrentActive
                        ? 'text-white'
                        : 'text-slate-200 group-hover:text-white'
                    }`}
                  >
                    {profile.displayName || profile.name}
                  </span>

                  <div className="min-h-[18px] flex items-center justify-center gap-1.5 text-[11px] font-medium text-slate-400">
                    {isManageMode ? (
                      <span className="text-slate-300">Edit profile</span>
                    ) : profile.isKids ? (
                      <span className="text-amber-300/90 tabular-nums">
                        Kids · {policy.maxAgeBand}
                      </span>
                    ) : isCurrentActive ? (
                      <span className="text-slate-300 tabular-nums">
                        Active{policy.maxAgeBand !== '18+' ? ` · ${policy.maxAgeBand}` : ''}
                      </span>
                    ) : policy.maxAgeBand !== '18+' ? (
                      <span className="tabular-nums">{policy.maxAgeBand}</span>
                    ) : (
                      <span className="text-slate-500">Standard</span>
                    )}
                  </div>
                </div>
              </motion.button>
            );
          })}

          {/* Add Profile Slot (up to 6 total profiles) */}
          {canAddProfile && (
            <motion.button
              {...profileGridNav.getItemProps(profiles.length)}
              data-tv-grid-item="true"
              role="listitem"
              type="button"
              onClick={openCreateModal}
              aria-label="Add new profile"
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              whileHover={!shouldReduceMotion ? 'hover' : undefined}
              whileTap={!shouldReduceMotion ? { scale: 0.97 } : undefined}
              transition={{
                opacity: { duration: 0.24, delay: profiles.length * 0.03 },
                y: { duration: 0.28, delay: profiles.length * 0.03, ease: [0.22, 1, 0.36, 1] },
                scale: { type: 'spring', stiffness: 360, damping: 28 }
              }}
              className="group w-full max-w-[168px] flex flex-col items-center text-center rounded-2xl p-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white cursor-pointer"
            >
              <motion.div
                className="w-24 h-24 sm:w-28 sm:h-28 md:w-32 md:h-32 lg:w-[136px] lg:h-[136px] aspect-square rounded-full border border-white/15 group-hover:border-white/55 bg-white/[0.03] group-hover:bg-white/[0.07] flex items-center justify-center transition-colors duration-200"
                variants={{
                  hover: {
                    y: -4,
                    scale: 1.03,
                    transition: { type: 'spring', stiffness: 380, damping: 24, mass: 0.75 }
                  }
                }}
              >
                <Plus className="w-7 h-7 sm:w-8 sm:h-8 text-slate-400 group-hover:text-white transition-colors duration-200" />
              </motion.div>

              <div className="mt-3.5 w-full space-y-1">
                <span className="block text-sm sm:text-[15px] font-medium text-slate-300 group-hover:text-white transition-colors duration-200">
                  Add Profile
                </span>
                <span className="block min-h-[18px] text-[11px] text-slate-500 tabular-nums">
                  {6 - profiles.length} remaining
                </span>
              </div>
            </motion.button>
          )}
        </div>

        {/* Actions Strip */}
        <div
          data-tv-zone="profiles-footer"
          className="mt-10 sm:mt-14 flex flex-col items-center gap-4"
        >
          <button
            type="button"
            onClick={() => setIsManageMode((prev) => !prev)}
            className={`min-h-[44px] px-6 rounded-xl text-xs sm:text-sm font-semibold tracking-tight transition-colors cursor-pointer inline-flex items-center gap-2 border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
              isManageMode
                ? 'bg-white text-black border-white hover:bg-neutral-200'
                : 'bg-white/[0.05] hover:bg-white/[0.1] text-white border-white/15 hover:border-white/30'
            }`}
          >
            {isManageMode ? (
              <>
                <Check className="w-4 h-4" />
                <span>Done Managing</span>
              </>
            ) : (
              <>
                <Pencil className="w-3.5 h-3.5" />
                <span>Manage Profiles</span>
              </>
            )}
          </button>

          <label className="inline-flex items-center gap-2.5 text-xs text-slate-400 hover:text-slate-200 cursor-pointer transition-colors min-h-[40px] px-2">
            <input
              type="checkbox"
              checked={rememberProfile}
              onChange={(e) => setRememberProfile(e.target.checked)}
              className="w-4 h-4 accent-white rounded cursor-pointer"
            />
            <span>Remember my profile on this device</span>
          </label>
        </div>
      </main>

      {/* Subtle Footer */}
      <footer className="relative z-10 w-full text-center px-4 pb-5 pt-2 text-[11px] text-slate-500">
        <span>ULTRA+ by ULTRAGLITCH</span>
      </footer>

      {/* PIN VERIFICATION MODAL (Fixed maxLength to match 4–8 digit PIN support) */}
      <AnimatePresence>
        {pinPromptProfile && (
          <motion.div
            initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) setPinPromptProfile(null);
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/82 backdrop-blur-md"
            role="dialog"
            aria-modal="true"
            data-tv-modal="true"
            aria-label="Enter profile PIN"
          >
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-sm rounded-2xl bg-[#0C0F16] border border-white/[0.12] p-6 sm:p-7 space-y-6 shadow-2xl relative text-center"
            >
              <button
                type="button"
                data-tv-modal-close="true"
                onClick={() => setPinPromptProfile(null)}
                className="absolute top-3.5 right-3.5 min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                aria-label="Close PIN prompt"
              >
                <X className="w-5 h-5" />
              </button>

              <div className="flex flex-col items-center gap-3 pt-1">
                <ProfileAvatar profile={pinPromptProfile} size="lg" showFrame={false} />
                <div className="space-y-1">
                  <h2 className="text-lg font-semibold text-white">Profile Locked</h2>
                  <p className="text-xs text-slate-400">
                    Enter the 4–8 digit PIN for{' '}
                    <span className="text-slate-200 font-medium">
                      {pinPromptProfile.displayName || pinPromptProfile.name}
                    </span>
                  </p>
                </div>
              </div>

              <form onSubmit={handlePinSubmit} className="space-y-4">
                <div>
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    autoFocus
                    placeholder="••••"
                    aria-label="Profile PIN"
                    value={enteredPin}
                    onChange={(e) => {
                      setEnteredPin(e.target.value.replace(/\D/g, ''));
                      setPinError(false);
                    }}
                    className={`w-full min-h-[52px] text-center text-2xl tracking-[0.42em] px-4 rounded-xl bg-black/50 border ${
                      pinError ? 'border-rose-500' : 'border-white/15 focus:border-white'
                    } text-white font-mono focus:outline-none transition-colors`}
                  />
                  {pinError && (
                    <p role="alert" className="text-xs text-rose-400 mt-2 font-medium">
                      Incorrect PIN. Enter 4 to 8 digits and try again.
                    </p>
                  )}
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPinPromptProfile(null)}
                    className="flex-1 min-h-[44px] rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-semibold text-xs cursor-pointer transition-colors"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 min-h-[44px] rounded-xl bg-white text-black hover:bg-neutral-200 font-bold text-xs cursor-pointer transition-colors"
                  >
                    Unlock Profile
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* EDIT PROFILE MODAL — Compact Tabbed Layout */}
      <AnimatePresence>
        {editingProfile && editPreviewProfile && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeEditModal();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/84 backdrop-blur-md overflow-y-auto"
            role="dialog"
            aria-modal="true"
            data-tv-modal="true"
            aria-label="Edit profile"
          >
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-2xl my-auto rounded-2xl bg-[#0C0F16] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
            >
              {/* Modal Header with Live Preview */}
              <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <ProfileAvatar profile={editPreviewProfile} size="lg" showFrame={false} className="!w-12 !h-12 sm:!w-14 sm:!h-14" />
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                      Edit {editName.trim() || editingProfile.displayName || editingProfile.name}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      {editIsKids ? 'Kids profile' : 'Standard profile'} · Max {editAgeBand} · {editRatingRegion}
                      {editIsLocked ? ' · PIN locked' : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-tv-modal-close="true"
                  onClick={closeEditModal}
                  disabled={isSubmittingEdit}
                  className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  aria-label="Close edit profile"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Clean Tab Switcher */}
              <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-white/[0.06] flex items-center gap-1 shrink-0" role="tablist" aria-label="Edit profile sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={editTab === 'identity'}
                  onClick={() => setEditTab('identity')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    editTab === 'identity'
                      ? 'bg-white text-black'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <UserRound className="w-3.5 h-3.5" />
                  <span>Name &amp; Avatar</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={editTab === 'safety'}
                  onClick={() => setEditTab('safety')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    editTab === 'safety'
                      ? 'bg-white text-black'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Safety &amp; PIN</span>
                </button>
              </div>

              <form onSubmit={handleSaveEdit} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 custom-scrollbar">
                  {editError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{editError}</span>
                    </div>
                  )}

                  {editTab === 'identity' ? (
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <label htmlFor="edit-profile-name" className="text-xs font-semibold text-slate-200 block">
                          Display Name
                        </label>
                        <input
                          id="edit-profile-name"
                          type="text"
                          required
                          maxLength={30}
                          value={editName}
                          onChange={(e) => {
                            setEditName(e.target.value);
                            if (editError) setEditError(null);
                          }}
                          placeholder="Profile name"
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-black/45 border border-white/15 focus:border-white text-white text-sm font-medium focus:outline-none transition-colors"
                        />
                        <p className="text-[11px] text-slate-500">Shown on the selector screen and across watchlists (max 30 characters).</p>
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-200 block">Avatar</label>
                        <AvatarPickerSection
                          avatarType={editAvatarType}
                          presetAvatarId={editPresetAvatar}
                          customAvatarUrl={editCustomAvatarUrl}
                          onSelectInitials={() => setEditAvatarType('initials')}
                          onSelectPreset={(presetId) => {
                            setEditPresetAvatar(presetId);
                            setEditAvatarType('preset');
                          }}
                          onOpenUploader={() => setCropTarget('edit')}
                          onRemoveCustomAvatar={() => {
                            if (editSessionUploadedUrlRef.current && user?.id) {
                              void deleteProfileAvatarByUrl(editSessionUploadedUrlRef.current, user.id);
                              editSessionUploadedUrlRef.current = null;
                            }
                            setEditCustomAvatarUrl(null);
                            setEditAvatarType('preset');
                          }}
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-200 block">Accent Color</label>
                        <p className="text-[11px] text-slate-500">Used for hover glow and initials avatar backgrounds.</p>
                        <div className="flex flex-wrap gap-2.5 pt-0.5">
                          {ACCENT_COLOR_OPTIONS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setEditAccentColor(c.hex)}
                              style={{ backgroundColor: c.hex }}
                              className={`w-9 h-9 rounded-full transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                                editAccentColor === c.hex
                                  ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0C0F16] scale-105'
                                  : 'opacity-75 hover:opacity-100'
                              }`}
                              title={c.name}
                              aria-label={`Select ${c.name} accent color`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="p-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/10 flex items-center justify-between gap-3 cursor-pointer transition-colors">
                          <div className="flex items-start gap-2.5">
                            <Shield className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-xs font-semibold text-white">Kids Profile</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">Restricts catalog to family-safe titles.</div>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={editIsKids}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setEditIsKids(checked);
                              if (checked) {
                                setEditProfileType('child');
                                setEditAgeBand((prev) => (prev === 'All' || prev === '7+' ? prev : '7+'));
                              } else if (editProfileType === 'child') {
                                setEditProfileType('adult');
                              }
                            }}
                            className="w-4 h-4 accent-amber-400 rounded cursor-pointer shrink-0"
                          />
                        </label>

                        <label className="p-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/10 flex items-center justify-between gap-3 cursor-pointer transition-colors">
                          <div className="flex items-start gap-2.5">
                            <Lock className="w-4 h-4 text-slate-200 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-xs font-semibold text-white">PIN Lock</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">Require a 4–8 digit code to open.</div>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={editIsLocked}
                            onChange={(e) => setEditIsLocked(e.target.checked)}
                            className="w-4 h-4 accent-white rounded cursor-pointer shrink-0"
                          />
                        </label>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="space-y-1.5">
                          <label htmlFor="edit-age-band" className="text-xs font-semibold text-slate-200 block">
                            Maximum Age Band
                          </label>
                          <select
                            id="edit-age-band"
                            value={editAgeBand}
                            onChange={(e) => setEditAgeBand(e.target.value as UltraAgeBand)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-black/45 border border-white/15 focus:border-white text-xs font-medium text-white outline-none"
                          >
                            {ULTRA_BAND_METADATA.map((b) => (
                              <option key={b.band} value={b.band}>
                                {b.band} ({b.ageRangeLabel})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="edit-rating-region" className="text-xs font-semibold text-slate-200 block">
                            Rating Region
                          </label>
                          <select
                            id="edit-rating-region"
                            value={editRatingRegion}
                            onChange={(e) => setEditRatingRegion(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-black/45 border border-white/15 focus:border-white text-xs font-medium text-white outline-none"
                          >
                            {SUPPORTED_RATING_REGIONS.map((reg) => (
                              <option key={reg.code} value={reg.code}>
                                {reg.code} — {reg.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      {(editingProfile?.hasPin || editingProfile?.isLocked || editIsLocked) && (
                        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {(editingProfile?.hasPin || editingProfile?.isLocked) && (
                            <div className="space-y-1.5">
                              <label htmlFor="edit-current-pin" className="text-xs font-semibold text-slate-200 block">
                                Current PIN
                              </label>
                              <input
                                id="edit-current-pin"
                                type="password"
                                inputMode="numeric"
                                maxLength={8}
                                value={editCurrentPin}
                                onChange={(e) => setEditCurrentPin(e.target.value.replace(/\D/g, ''))}
                                placeholder="Required to unlock or loosen"
                                className="w-full min-h-[44px] px-4 rounded-xl bg-black/50 border border-white/15 focus:border-white text-white font-mono text-center tracking-widest text-sm focus:outline-none"
                              />
                            </div>
                          )}
                          {editIsLocked && (
                            <div className="space-y-1.5">
                              <label htmlFor="edit-new-pin" className="text-xs font-semibold text-slate-200 block">
                                {editingProfile?.hasPin ? 'New PIN (optional)' : 'Set 4–8 Digit PIN'}
                              </label>
                              <input
                                id="edit-new-pin"
                                type="password"
                                inputMode="numeric"
                                maxLength={8}
                                value={editPin}
                                onChange={(e) => setEditPin(e.target.value.replace(/\D/g, ''))}
                                placeholder="4–8 digits"
                                className="w-full min-h-[44px] px-4 rounded-xl bg-black/50 border border-white/15 focus:border-white text-white font-mono text-center tracking-widest text-sm focus:outline-none"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Sticky Footer Actions */}
                <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#0A0D13] flex flex-wrap items-center justify-between gap-3 shrink-0">
                  {profiles.length > 1 ? (
                    confirmDeleteEdit ? (
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleDeleteProfile}
                          disabled={isSubmittingEdit}
                          className="min-h-[44px] px-3.5 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-rose-100 text-xs font-semibold cursor-pointer transition-colors"
                        >
                          Confirm Delete
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteEdit(false)}
                          className="min-h-[44px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-300 text-xs font-medium cursor-pointer"
                        >
                          Keep
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={handleDeleteProfile}
                        className="min-h-[44px] px-3.5 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete Profile</span>
                      </button>
                    )
                  ) : (
                    <span className="text-[11px] text-slate-500">Primary profile cannot be deleted</span>
                  )}

                  <div className="flex items-center gap-2.5 ml-auto">
                    <button
                      type="button"
                      onClick={closeEditModal}
                      disabled={isSubmittingEdit}
                      className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-semibold text-xs cursor-pointer transition-colors disabled:opacity-40"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmittingEdit}
                      className="min-h-[44px] px-5 rounded-xl bg-white text-black hover:bg-neutral-200 font-bold text-xs disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      {isSubmittingEdit ? 'Saving...' : 'Save Changes'}
                    </button>
                  </div>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CREATE PROFILE MODAL — Compact Tabbed Layout */}
      <AnimatePresence>
        {isCreateOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => {
              if (e.target === e.currentTarget) closeCreateModal();
            }}
            className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/84 backdrop-blur-md overflow-y-auto"
            role="dialog"
            aria-modal="true"
            data-tv-modal="true"
            aria-label="Create new profile"
          >
            <motion.div
              initial={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={shouldReduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.97, y: 10 }}
              transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
              className="w-full max-w-2xl my-auto rounded-2xl bg-[#0C0F16] border border-white/[0.12] shadow-2xl overflow-hidden flex flex-col max-h-[90dvh]"
            >
              {/* Header with Live Preview */}
              <div className="px-5 sm:px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
                <div className="flex items-center gap-3.5 min-w-0">
                  <ProfileAvatar profile={createPreviewProfile} size="lg" showFrame={false} className="!w-12 !h-12 sm:!w-14 sm:!h-14" />
                  <div className="min-w-0">
                    <h2 className="text-base sm:text-lg font-semibold text-white truncate">
                      {newProfileName.trim() ? newProfileName.trim() : 'Create New Profile'}
                    </h2>
                    <p className="text-[11px] text-slate-400 truncate">
                      {newIsKids ? 'Kids profile' : 'Standard profile'} · Max {newAgeBand} · {newRatingRegion}
                      {newPin ? ' · PIN protected' : ''}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  data-tv-modal-close="true"
                  onClick={closeCreateModal}
                  disabled={isSubmittingCreate}
                  className="min-h-[44px] min-w-[44px] rounded-full hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"
                  aria-label="Close create profile"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Tab Switcher */}
              <div className="px-5 sm:px-6 pt-3 pb-2 border-b border-white/[0.06] flex items-center gap-1 shrink-0" role="tablist" aria-label="Create profile sections">
                <button
                  type="button"
                  role="tab"
                  aria-selected={createTab === 'identity'}
                  onClick={() => setCreateTab('identity')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    createTab === 'identity'
                      ? 'bg-white text-black'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Name &amp; Avatar</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={createTab === 'safety'}
                  onClick={() => setCreateTab('safety')}
                  className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                    createTab === 'safety'
                      ? 'bg-white text-black'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>Safety &amp; PIN</span>
                </button>
              </div>

              <form onSubmit={handleCreateProfile} className="flex flex-col flex-1 min-h-0">
                <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5 custom-scrollbar">
                  {createError && (
                    <div
                      role="alert"
                      className="p-3.5 rounded-xl bg-rose-500/12 border border-rose-500/35 text-rose-200 text-xs font-medium flex items-start gap-2.5"
                    >
                      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                      <span>{createError}</span>
                    </div>
                  )}

                  {createTab === 'identity' ? (
                    <div className="space-y-5">
                      <div className="space-y-1.5">
                        <label htmlFor="create-profile-name" className="text-xs font-semibold text-slate-200 block">
                          Profile Name *
                        </label>
                        <input
                          id="create-profile-name"
                          type="text"
                          required
                          autoFocus
                          maxLength={30}
                          value={newProfileName}
                          onChange={(e) => {
                            setNewProfileName(e.target.value);
                            if (createError) setCreateError(null);
                          }}
                          placeholder="e.g. Jordan, Living Room, Kids"
                          className="w-full min-h-[44px] px-3.5 rounded-xl bg-black/45 border border-white/15 focus:border-white text-white text-sm font-medium focus:outline-none transition-colors"
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-200 block">Avatar</label>
                        <AvatarPickerSection
                          avatarType={newAvatarType}
                          presetAvatarId={newPresetAvatar}
                          customAvatarUrl={newCustomAvatarUrl}
                          onSelectInitials={() => setNewAvatarType('initials')}
                          onSelectPreset={(presetId) => {
                            setNewPresetAvatar(presetId);
                            setNewAvatarType('preset');
                          }}
                          onOpenUploader={() => setCropTarget('create')}
                          onRemoveCustomAvatar={() => {
                            if (newCustomAvatarUrl && user?.id) {
                              void deleteProfileAvatarByUrl(newCustomAvatarUrl, user.id);
                            }
                            setNewCustomAvatarUrl(null);
                            setNewAvatarType('preset');
                          }}
                        />
                      </div>

                      <div className="space-y-2">
                        <label className="text-xs font-semibold text-slate-200 block">Accent Color</label>
                        <div className="flex flex-wrap gap-2.5 pt-0.5">
                          {ACCENT_COLOR_OPTIONS.map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setNewAccentColor(c.hex)}
                              style={{ backgroundColor: c.hex }}
                              className={`w-9 h-9 rounded-full transition-transform cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                                newAccentColor === c.hex
                                  ? 'ring-2 ring-white ring-offset-2 ring-offset-[#0C0F16] scale-105'
                                  : 'opacity-75 hover:opacity-100'
                              }`}
                              title={c.name}
                              aria-label={`Select ${c.name} accent color`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <label className="p-4 rounded-xl bg-white/[0.03] hover:bg-white/[0.05] border border-white/10 flex items-center justify-between gap-3 cursor-pointer transition-colors">
                          <div className="flex items-start gap-2.5">
                            <Shield className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                            <div>
                              <div className="text-xs font-semibold text-white">Kids Profile</div>
                              <div className="text-[11px] text-slate-400 mt-0.5">Child-safe catalog (7+ default).</div>
                            </div>
                          </div>
                          <input
                            type="checkbox"
                            checked={newIsKids}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setNewIsKids(checked);
                              setNewAgeBand(checked ? '7+' : '18+');
                            }}
                            className="w-4 h-4 accent-amber-400 rounded cursor-pointer shrink-0"
                          />
                        </label>

                        <div className="p-4 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
                          <label htmlFor="create-pin" className="text-xs font-semibold text-white flex items-center gap-1.5">
                            <Lock className="w-3.5 h-3.5 text-slate-300" />
                            <span>Optional 4–8 Digit PIN</span>
                          </label>
                          <input
                            id="create-pin"
                            type="password"
                            inputMode="numeric"
                            maxLength={8}
                            value={newPin}
                            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                            placeholder="Leave blank for open"
                            className="w-full min-h-[40px] px-3 rounded-lg bg-black/50 border border-white/15 focus:border-white text-white font-mono text-center tracking-widest text-xs focus:outline-none"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        <div className="space-y-1.5">
                          <label htmlFor="create-age-band" className="text-xs font-semibold text-slate-200 block">
                            Age Band Limit
                          </label>
                          <select
                            id="create-age-band"
                            value={newAgeBand}
                            onChange={(e) => setNewAgeBand(e.target.value as UltraAgeBand)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-black/45 border border-white/15 focus:border-white text-xs font-medium text-white outline-none"
                          >
                            {ULTRA_BAND_METADATA.map((b) => (
                              <option key={b.band} value={b.band}>
                                {b.band} ({b.ageRangeLabel})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="space-y-1.5">
                          <label htmlFor="create-rating-region" className="text-xs font-semibold text-slate-200 block">
                            Rating Region
                          </label>
                          <select
                            id="create-rating-region"
                            value={newRatingRegion}
                            onChange={(e) => setNewRatingRegion(e.target.value)}
                            className="w-full min-h-[44px] px-3 rounded-xl bg-black/45 border border-white/15 focus:border-white text-xs font-medium text-white outline-none"
                          >
                            {SUPPORTED_RATING_REGIONS.map((reg) => (
                              <option key={reg.code} value={reg.code}>
                                {reg.code} — {reg.name}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="px-5 sm:px-6 py-4 border-t border-white/[0.08] bg-[#0A0D13] flex items-center justify-end gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={closeCreateModal}
                    disabled={isSubmittingCreate}
                    className="min-h-[44px] px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.12] text-slate-200 font-semibold text-xs cursor-pointer transition-colors disabled:opacity-40"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingCreate}
                    className="min-h-[44px] px-5 rounded-xl bg-white text-black hover:bg-neutral-200 font-bold text-xs disabled:opacity-50 cursor-pointer transition-colors"
                  >
                    {isSubmittingCreate ? 'Creating...' : 'Create Profile'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* CUSTOM AVATAR UPLOAD & CROPPER MODAL */}
      <AvatarCropModal
        isOpen={cropTarget !== null}
        onClose={() => setCropTarget(null)}
        userId={user?.id}
        profileId={cropTarget === 'edit' ? editingProfile?.id : `new_${profiles.length + 1}`}
        onCropComplete={(uploadedUrl) => {
          if (cropTarget === 'edit') {
            if (editSessionUploadedUrlRef.current && editSessionUploadedUrlRef.current !== uploadedUrl && user?.id) {
              void deleteProfileAvatarByUrl(editSessionUploadedUrlRef.current, user.id);
            }
            editSessionUploadedUrlRef.current = uploadedUrl;
            setEditCustomAvatarUrl(uploadedUrl);
            setEditAvatarType('custom');
          } else if (cropTarget === 'create') {
            if (newCustomAvatarUrl && newCustomAvatarUrl !== uploadedUrl && user?.id) {
              void deleteProfileAvatarByUrl(newCustomAvatarUrl, user.id);
            }
            setNewCustomAvatarUrl(uploadedUrl);
            setNewAvatarType('custom');
          }
          setCropTarget(null);
        }}
      />
    </div>
  );
};
