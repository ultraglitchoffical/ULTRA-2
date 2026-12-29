// Client-side Knowledge Base Service — attaches real verified Bearer JWT for admin mutations.

import { supportApi } from './supportService';
import type { SupportKbArticle } from '../types/support';

export interface KbArticleItem {
  id: string;
  title: string;
  category: string;
  content: string;
  summary: string;
  tags: string[];
  isPublished?: boolean;
  isAiEnabled?: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

function mapToLegacyItem(a: SupportKbArticle): KbArticleItem {
  return {
    id: a.id,
    title: a.title,
    category: a.category.toUpperCase(),
    content: a.content,
    summary: a.summary,
    tags: a.tags,
    isPublished: a.isPublished,
    isAiEnabled: a.isPublished,
    createdBy: a.createdByEmail,
    createdAt: a.createdAt,
    updatedAt: a.updatedAt
  };
}

export const knowledgeBaseService = {
  async fetchArticles(category?: string, search?: string): Promise<KbArticleItem[]> {
    const list = await supportApi.listKbArticles({
      category: category && category !== 'ALL' ? category.toLowerCase() : undefined,
      search
    });
    return list.map(mapToLegacyItem);
  },

  async createArticle(article: Omit<KbArticleItem, 'id' | 'createdAt' | 'updatedAt'>): Promise<KbArticleItem> {
    const created = await supportApi.createKbArticle({
      title: article.title,
      category: article.category.toLowerCase(),
      content: article.content,
      summary: article.summary,
      tags: article.tags,
      isPublished: article.isPublished !== false
    });
    return mapToLegacyItem(created);
  },

  async updateArticle(id: string, updates: Partial<KbArticleItem>): Promise<KbArticleItem> {
    const updated = await supportApi.updateKbArticle(id, {
      ...(updates.title !== undefined && { title: updates.title }),
      ...(updates.category !== undefined && { category: updates.category.toLowerCase() }),
      ...(updates.content !== undefined && { content: updates.content }),
      ...(updates.summary !== undefined && { summary: updates.summary }),
      ...(updates.tags !== undefined && { tags: updates.tags }),
      ...(updates.isPublished !== undefined && { isPublished: updates.isPublished })
    });
    return mapToLegacyItem(updated);
  },

  async deleteArticle(id: string): Promise<boolean> {
    await supportApi.deleteKbArticle(id);
    return true;
  }
};
