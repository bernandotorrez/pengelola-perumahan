import { describe, expect, it } from 'vitest';
import { readFirebaseConfig } from './config';

const full = {
  VITE_FIREBASE_API_KEY: 'key',
  VITE_FIREBASE_PROJECT_ID: 'proj',
  VITE_FIREBASE_MESSAGING_SENDER_ID: '123',
  VITE_FIREBASE_APP_ID: '1:123:web:abc',
  VITE_FIREBASE_VAPID_KEY: 'vapid',
};

describe('readFirebaseConfig', () => {
  it('stays off when nothing is configured', () => {
    expect(readFirebaseConfig({})).toBeNull();
  });

  it('stays off when any required value is missing or blank', () => {
    expect(readFirebaseConfig({ ...full, VITE_FIREBASE_VAPID_KEY: undefined })).toBeNull();
    expect(readFirebaseConfig({ ...full, VITE_FIREBASE_APP_ID: '   ' })).toBeNull();
  });

  it('returns the config when every required value is present', () => {
    expect(readFirebaseConfig({ ...full, VITE_FIREBASE_AUTH_DOMAIN: 'proj.firebaseapp.com' })).toEqual({
      apiKey: 'key',
      authDomain: 'proj.firebaseapp.com',
      projectId: 'proj',
      messagingSenderId: '123',
      appId: '1:123:web:abc',
      vapidKey: 'vapid',
    });
  });
});
