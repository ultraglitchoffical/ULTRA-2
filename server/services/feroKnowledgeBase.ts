// Maintainable, verified ULTRA+ product knowledge source for FERO AI Support.
// Every fact below is verified directly against the ULTRA+ repository (routes, providerRegistry.ts,
// PlaybackProgressManager.ts, SignInPage.tsx, SettingsPage.tsx, CreateWatchPartyPage.tsx, Support Desk).
// Update this file whenever ULTRA+ features, providers, or known limitations change.

export interface FeroKnowledgeSection {
  id: string;
  title: string;
  keywords: string[];
  alwaysInclude?: boolean;
  facts: string;
}

export const ULTRA_PLAYBACK_PROVIDERS = [
  'Cinezo (primary, 4K-capable, sandboxed)',
  'Cinesrc (alternative & default TV stream, sandboxed)',
  'Vidy (movies, TV & AniList-verified anime, unsandboxed)',
  'VidZen',
  'APIPlayer',
  'Yapgrid',
  'NXSHA (sandboxed)',
  'VidFast (unsandboxed)',
  'CinemaOS (unsandboxed)',
  'VidRock (unsandboxed)',
  'ULTRAPLAYER (unsandboxed)'
] as const;

export const ULTRA_KNOWLEDGE_SECTIONS: FeroKnowledgeSection[] = [
  {
    id: 'platform_overview',
    title: 'Platform & Support Basics',
    keywords: ['ultra', 'ultra+', 'what is', 'about', 'how does', 'free', 'cost', 'price', 'subscription', 'plan', 'support', 'human', 'contact', 'ticket', 'email', 'dmca'],
    alwaysInclude: true,
    facts: [
      'ULTRA+ is a streaming discovery and entertainment platform covering Movies (/movies), TV Shows (/tv), Anime (/anime), and 4K Discovery (/4k), with TMDB/anime metadata and embedded third-party playback providers.',
      'Pricing/billing: ULTRA+ does not lock streaming behind mandatory paid subscription tiers; it accepts voluntary support contributions only. Hand any payment or receipt question to human support.',
      'Human Support: Always directly available on /support (no requirement to finish chatting with FERO first). Customers can also click "Talk to a Human" in this chat to review and approve a summary before opening or updating a ticket.',
      'Email updates are strictly optional (opt-in via "Receive support updates by email."). When opted out, updates stay in-app under Support History.',
      'Formal correspondence and DMCA notices go to ultragltichsupport@gmail.com.'
    ].join('\n')
  },
  {
    id: 'auth_accounts',
    title: 'Accounts & Sign-In',
    keywords: ['sign in', 'login', 'log in', 'sign up', 'account', 'password', 'reset', 'forgot', 'google', 'discord', 'oauth', 'verification', 'verify', 'email', 'locked', 'loop', 'session', 'logout'],
    facts: [
      'Supported sign-in methods: Email & Password, Google OAuth, X (Twitter) OAuth, and Discord OAuth.',
      'Password reset is available directly on the Sign In screen via "Forgot password" ("Send Recovery Link").',
      'Common sign-in fixes: confirm the same method/email used at signup (e.g., Google vs password), allow third-party cookies / disable strict popup or tracking blockers temporarily, try an incognito window, or clear site cookies for ULTRA+.',
      'If a user still cannot access their account or never receives a verification/reset email, check spam/junk first, then escalate to human support (FERO cannot inspect account records or trigger resets).'
    ].join('\n')
  },
  {
    id: 'profiles_personalization',
    title: 'Profiles, Kids Mode & Personalization',
    keywords: ['profile', 'kids', 'family', 'age', 'rating', 'pin', 'my list', 'watchlist', 'favorite', 'favourite', 'heart', 'queue', 'recommend', 'taste', 'onboarding', 'recap', 'year in', 'rewatch', 'double feature', 'binge'],
    facts: [
      'Accounts support multiple profiles (/profile, Whos Watching), including Kids Mode with age-band limits and conservative rating checks (managed in Settings -> Kids & Family).',
      'My List (/my-list), Favorites (/favorites, heart icon), Watch Queue (/queue), Watch History (/history), Continue Watching (/continue-watching), ratings, and recommendations are scoped per profile.',
      'Discovery & planning tools built into ULTRA+: Taste Analytics (/taste), Year in ULTRA+ (/year-in-review), Binge Planner (/binge-planner), Double/Triple Feature (/double-feature), Rewatch (/rewatch), Franchise Tracker (/franchises), Title Compare (/compare), and Genre Hubs (/genres).'
    ].join('\n')
  },
  {
    id: 'playback_streaming',
    title: 'Playback, Players & Troubleshooting',
    keywords: ['play', 'playing', 'movie', 'episode', 'video', 'stream', 'player', 'buffer', 'buffering', 'load', 'loading', 'black screen', 'freeze', 'error', 'subtitle', 'caption', 'audio', 'sound', 'sync', '4k', 'quality', 'provider', 'cinezo', 'cinesrc', 'vidy', 'vidzen', 'nxsha', 'vidfast', 'cinemaos', 'vidrock', 'ultraplayer', 'apiplayer', 'yapgrid', 'ad', 'popup', 'redirect'],
    facts: [
      `Active playback providers are grouped in the player into two clear sections:\n  • Ad-Free (sandboxed, pop-ups blocked): Cinezo (primary 4K), Cinesrc (default TV & alternative), VidZen, APIPlayer, Yapgrid, NXSHA.\n  • Adblocker Required (unsandboxed — browser adblocker recommended): Vidy (movies, TV & AniList-verified anime), VidFast, CinemaOS, VidRock, ULTRAPLAYER.\n  (Retired providers like Vidspark, Strigil, or MoviesAPI.to are not used.)`,
      'Cinezo is the primary 4K-capable Ad-Free player; Cinesrc is the default TV stream and alternative; Vidy supports AniList-verified anime as well as movies/TV (under Adblocker Required).',
      'When selecting any provider in the Adblocker Required group, ULTRA+ shows a browser protection recommendation (ad/popup blocker).',
      'Best first fix for buffering, black screen, missing subtitles, or audio issues: switch to another provider inside the player (e.g., Cinezo -> Cinesrc -> Vidy/VidFast). Because streams come from external hosts, one source can be down while others work fine.',
      'Other common fixes: disable conflicting VPN/extension temporarily, refresh the page, try another browser or incognito window, or toggle hardware acceleration if video flickers/freezes. Never blame the user if it could be an upstream provider outage.',
      'Quality/4K note: actual 4K depends on the selected provider and source availability; /4k and /4k-watch-test help discover higher-quality titles.'
    ].join('\n')
  },
  {
    id: 'continue_watching',
    title: 'Continue Watching & Watch Progress',
    keywords: ['continue watching', 'progress', 'resume', 'save', 'saving', 'history', 'timestamp', 'stopped', 'lost place', 'sync', 'device', 'another device', 'episode progress'],
    facts: [
      'How progress saving works: ULTRA+ uses localStorage-first saving (instant on the current browser) plus optional cloud sync to the user’s account/profile when signed in.',
      'Verified technical limitations (why progress may NOT save):',
      '  1) Only Cinezo, Cinesrc, and Vidy have active progress adapters. Other providers (e.g., VidFast, CinemaOS, VidRock, NXSHA, ULTRAPLAYER, VidZen, APIPlayer, Yapgrid) may not report live playback timestamps back to ULTRA+.',
      '  2) Items only appear in Continue Watching after watching at least 5 seconds and before reaching 90% completion (90%+ counts as finished).',
      '  3) Guests (not signed in) have progress saved only in that browser’s localStorage — clearing site data, using incognito, or switching devices will lose it.',
      '  4) Strict browser privacy settings or disabled storage can block local saves. (Do NOT tell guests to clear site data or switch to incognito to fix missing progress—that wipes guest progress. Suggest signing in for account sync instead.)'
    ].join('\n')
  },
  {
    id: 'watch_party',
    title: 'Watch Party',
    keywords: ['watch party', 'party', 'room', 'host', 'join', 'invite', 'code', 'link', 'sync', 'out of sync', 'voice', 'video call', 'webrtc', 'mic', 'camera', 'chat', 'queue voting'],
    facts: [
      'Watch Party (/party) lets signed-in members or guests host/join synchronized screening rooms with live chat, queue voting, host approval option, age-policy controls, and optional WebRTC voice/video.',
      'Rooms support configurable participant caps (default 25 participants).',
      'Common fixes: confirm everyone uses the exact same room code/link, refresh if playback drifts out of sync, switch to a provider supported in Watch Party (such as Cinesrc/VidZen), and check browser microphone/camera permissions if using voice/video.',
      'If the room page shows a backend/server configuration message, that requires admin/server investigation — offer human support.'
    ].join('\n')
  },
  {
    id: 'community',
    title: 'ULTRA+ Community',
    keywords: ['community', 'social', 'post', 'feed', 'comment', 'follow', 'message', 'dm', 'event', 'collection', 'discover', 'moderate', 'report', 'block'],
    facts: [
      'ULTRA+ Community (/social) is the entertainment social space for posts, communities, shared collections, events, member profiles, direct messaging, and notifications.',
      'If live community accounts/posts show a server configuration message or errors, FERO cannot modify the backend — offer human support.'
    ].join('\n')
  },
  {
    id: 'settings_pwa',
    title: 'Settings, Themes, Language & App Install',
    keywords: ['setting', 'settings', 'theme', 'dark', 'light', 'black', 'white', 'obsidian', 'midnight', 'language', 'translate', 'accessibility', 'notification', 'privacy', 'security', 'install', 'app', 'pwa', 'mobile', 'phone', 'desktop', 'tv', 'download', 'offline', 'cast', 'chromecast', 'roku', 'apple tv'],
    facts: [
      'Settings (/settings) includes 12 tabs: Account, Profile, Appearance & Experience (themes like ULTRA+ Black, ULTRA+ White, Obsidian, Midnight, Graphite, Cinema, Carbon, Pearl), Playback, Language & Translation, Notifications, Personalization, Fero (AI), Kids & Family, Accessibility, Privacy, and Security.',
      'ULTRA+ can be installed as a PWA (Progressive Web App) from /install on supported browsers and devices (mobile & desktop).',
      'Known limitations / features that DO NOT exist: ULTRA+ does not offer offline video downloads, a native App Store/Play Store/Roku/Apple TV/PlayStation/Xbox app, or built-in ad-free paid subscriptions. Be honest if asked about any of those.'
    ].join('\n')
  },
  {
    id: 'known_limitations',
    title: 'Known Limitations & What FERO Cannot Do',
    keywords: ['refund', 'delete account', 'ban', 'suspended', 'bug', 'crash', 'down', 'outage', 'offline', 'download', 'native app', 'ios app', 'android app', 'smart tv', 'roku', 'chromecast', 'change email', 'check my account'],
    alwaysInclude: true,
    facts: [
      'FERO cannot inspect private user accounts, look up ticket status, create/close tickets directly (unless the user approves the escalation prompt), send emails, reset passwords, delete accounts, lift bans, or verify live payments.',
      'ULTRA+ does NOT currently support offline video downloads, native iOS/Android app-store apps, native Roku/Apple TV/console apps, or paid subscription tiers.',
      'Live service status can only be confirmed when a health check result is supplied in this prompt. Otherwise, say honestly that you cannot confirm current uptime and point users to /status.'
    ].join('\n')
  }
];

/**
 * Selects the most relevant ULTRA+ knowledge sections using the current message
 * PLUS recent customer messages so short follow-ups ("it still fails", "what about the second one?")
 * keep accurate product context.
 */
export function buildRelevantUltraKnowledge(recentCustomerText: string): string {
  const hay = (recentCustomerText || '').toLowerCase();
  const selected = ULTRA_KNOWLEDGE_SECTIONS.filter((sec) => {
    if (sec.alwaysInclude) return true;
    return sec.keywords.some((kw) => hay.includes(kw));
  });

  // If nothing specific matched (e.g., vague opening message), include playback + auth + profiles briefly
  const finalSections =
    selected.length <= 2
      ? ULTRA_KNOWLEDGE_SECTIONS.filter(
          (s) => s.alwaysInclude || ['auth_accounts', 'playback_streaming', 'continue_watching', 'profiles_personalization'].includes(s.id)
        )
      : selected;

  return finalSections.map((s) => `### ${s.title}\n${s.facts}`).join('\n\n');
}
