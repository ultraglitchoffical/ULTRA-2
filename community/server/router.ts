// Standalone Community Express Router (/api/social/*)
// Reuses existing SocialService, SupabaseSocialRepository, SocialRateLimiter, and shared mountSocialRoutes()
// with standalone Supabase-only JWT auth (zero Firebase or streaming dependencies).

import express from 'express';
import { SocialRepository, SupabaseSocialRepository } from '../../server/services/socialDb';
import { SocialRateLimiter, socialRateLimiter } from '../../server/services/socialRateLimiter';
import { SocialService } from '../../server/services/socialService';
import { mountSocialRoutes } from '../../server/routes/socialRoutesFactory';
import { createStandaloneAuthMiddleware } from './authMiddleware';

export interface CreateCommunityRouterOptions {
  repo?: SocialRepository;
  rateLimiter?: SocialRateLimiter;
  auth?: ReturnType<typeof createStandaloneAuthMiddleware>;
}

export function createCommunityRouter(options: CreateCommunityRouterOptions = {}) {
  const router = express.Router();
  const repo = options.repo || new SupabaseSocialRepository();
  const socialService = new SocialService(repo);
  const limiter = options.rateLimiter || socialRateLimiter;
  const auth = options.auth || createStandaloneAuthMiddleware();

  mountSocialRoutes(router, {
    socialService,
    rateLimiter: limiter,
    requireCommunityUser: auth.requireCommunityUser,
    optionalCommunityUser: auth.optionalCommunityUser
  });

  return router;
}
