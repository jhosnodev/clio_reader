import { FeedbackService } from '@clio-reader/feedback';
import type { LocalRepository } from '@clio-reader/storage';

let instance: FeedbackService | null = null;

function generateFeedbackId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

export function initFeedbackService(repository: LocalRepository): void {
  if (!instance) {
    instance = new FeedbackService(repository, generateFeedbackId);
  }
}

export function getFeedbackService(): FeedbackService {
  if (!instance) {
    throw new Error('Feedback service not initialized');
  }
  return instance;
}
