import { describe, it, expect } from 'vitest';
import path from 'path';
import { serveSafeUpload, UPLOAD_DIR } from '../src/server/uploads.ts';
import { recordSession, listUserSessions, revokeUserSession } from '../src/server/auth.ts';
import { sanitizeSlugUsername, formatCurrency } from '../src/types/nexora';
import { t } from '../src/lib/i18n';

describe('NEXORA Security & Domain Tests', () => {
  it('blocks path traversal attempts in upload serving', () => {
    expect(serveSafeUpload('../package.json')).toBeNull();
    expect(serveSafeUpload('..%2Fserver.ts')).toBeNull();
    expect(serveSafeUpload('nonexistent-file-1234.jpg')).toBeNull();
    expect(path.isAbsolute(UPLOAD_DIR)).toBe(true);
  });

  it('tracks and revokes user sessions accurately', () => {
    const s1 = recordSession('uid_test_1', 'user@example.com', 'Mozilla/5.0', '127.0.0.1');
    const s2 = recordSession('uid_test_1', 'user@example.com', 'Safari/17', '127.0.0.2');
    expect(listUserSessions('uid_test_1').length).toBe(2);

    const revoked = revokeUserSession('uid_test_1', s1.sessionId);
    expect(revoked).toBe(true);
    expect(listUserSessions('uid_test_1').map((s) => s.sessionId)).toEqual([s2.sessionId]);

    // Cannot revoke another user's session
    expect(revokeUserSession('uid_other', s2.sessionId)).toBe(false);
  });

  it('sanitizes usernames and formats currency cleanly', () => {
    expect(sanitizeSlugUsername('Ana Silva!@#', 'abcdef123456')).toBe('anasilva');
    expect(sanitizeSlugUsername('!', 'abcdef123456')).toBe('user_abcdef12');
    expect(formatCurrency(4990, 'EUR')).toContain('49');
  });

  it('provides full internationalization across PT, EN, ES, FR', () => {
    expect(t('pt', 'navFeed')).toBe('Feed');
    expect(t('en', 'navMessages')).toBe('Messages');
    expect(t('es', 'navLive')).toBe('En Vivo');
    expect(t('fr', 'navWallet')).toBe('Portefeuille');
  });
});
