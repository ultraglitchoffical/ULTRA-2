// ULTRA+ Social Platform — Express API Router (/api/social/*)
// Reuses verified Supabase/Firebase token middleware from authTokenVerifier.ts
// and shared mountSocialRoutes() so main ULTRA+ and standalone Community expose 100% identical routes.

import express from 'express';
import {
  optionalCommunityUser,
  requireCommunityUser
} from '../middleware/authTokenVerifier';
import { SupabaseSocialRepository } from '../services/socialDb';
import { socialRateLimiter } from '../services/socialRateLimiter';
import { SocialService } from '../services/socialService';
import { mountSocialRoutes } from './socialRoutesFactory';

export const socialApiRouter = express.Router();

const productionSocialRepo = new SupabaseSocialRepository();
const socialService = new SocialService(productionSocialRepo);

mountSocialRoutes(socialApiRouter, {
  socialService,
  rateLimiter: socialRateLimiter,
  requireCommunityUser,
  optionalCommunityUser
});
