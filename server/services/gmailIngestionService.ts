// Legacy shim — mock inbox batch permanently removed.
// All real Gmail OAuth synchronization now runs through server/services/gmailOAuthService.ts.

import { defaultSupportRepository } from './supportRepository';
import { getSupportGmailAddress, syncGmailInbox } from './gmailOAuthService';

export class GmailIngestionService {
  private targetInbox = getSupportGmailAddress();

  async syncInbox() {
    try {
      const log = await syncGmailInbox(defaultSupportRepository, 'manual');
      return {
        inbox: this.targetInbox,
        processed: log.messagesScanned,
        created: log.ticketsCreated,
        updated: log.ticketsUpdated,
        duplicatesSkipped: log.duplicatesSkipped,
        status: log.status,
        message: `Synced ${log.messagesImported} message(s) from ${this.targetInbox}.`
      };
    } catch (err: any) {
      return {
        inbox: this.targetInbox,
        processed: 0,
        created: 0,
        updated: 0,
        duplicatesSkipped: 0,
        status: 'disconnected' as const,
        message: err?.message || `Support mailbox ${this.targetInbox} is not connected.`
      };
    }
  }
}

export const gmailIngestionService = new GmailIngestionService();
