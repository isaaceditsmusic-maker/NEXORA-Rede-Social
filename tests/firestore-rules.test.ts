import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';

describe('NEXORA Firestore Security Rules Static Invariants', () => {
  const rulesText = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8'));

  it('starts with global default deny catch-all', () => {
    expect(rulesText).toContain('match /{document=**} {\n      allow read, write: if false;\n    }');
  });

  it('enforces verified email, ID validation, and PII isolation', () => {
    expect(rulesText).toContain('request.auth.token.email_verified == true');
    expect(rulesText).toContain('function isValidId(id)');
    expect(rulesText).toContain('match /private/{docId}');
    expect(rulesText).toContain('isOwner(userId) || isAdmin()');
  });

  it('prevents wallet balance inflation and shadow verification from clients', () => {
    expect(rulesText).toContain('incoming().availableCents == 0');
    expect(rulesText).toContain('incoming().availableCents == existing().availableCents');
    expect(rulesText).toContain('incoming().isVerified == false');
    expect(rulesText).toContain('incoming().isSuspended == false');
  });

  it('covers all top-level collections declared in firebase-blueprint.json', () => {
    const paths = Object.keys(blueprint.firestore);
    const topCollections = new Set(paths.map((p) => p.split('/')[1]));
    for (const col of topCollections) {
      expect(rulesText).toContain(`match /${col}/`);
    }
  });
});
