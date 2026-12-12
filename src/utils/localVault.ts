import { GeneratedTake, VoiceProfile } from '../types';

const DB_NAME = 'khmer_voice_studio_v1';
const DB_VERSION = 1;
const VOICES_STORE = 'voices';
const VOICE_BLOBS_STORE = 'voice_blobs';
const TAKES_STORE = 'takes';
const TAKE_BLOBS_STORE = 'take_blobs';

function openStudioDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(VOICES_STORE)) {
        db.createObjectStore(VOICES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(VOICE_BLOBS_STORE)) {
        db.createObjectStore(VOICE_BLOBS_STORE);
      }
      if (!db.objectStoreNames.contains(TAKES_STORE)) {
        db.createObjectStore(TAKES_STORE, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(TAKE_BLOBS_STORE)) {
        db.createObjectStore(TAKE_BLOBS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open local IndexedDB vault.'));
  });
}

export async function listClonedVoices(): Promise<VoiceProfile[]> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VOICES_STORE, 'readonly');
    const store = tx.objectStore(VOICES_STORE);
    const req = store.getAll();
    req.onsuccess = () => {
      const items = (req.result as VoiceProfile[]) || [];
      resolve(items.sort((a, b) => b.createdAt - a.createdAt));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveClonedVoice(profile: VoiceProfile, referenceBlob?: Blob): Promise<void> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([VOICES_STORE, VOICE_BLOBS_STORE], 'readwrite');
    tx.objectStore(VOICES_STORE).put(profile);
    if (referenceBlob) {
      tx.objectStore(VOICE_BLOBS_STORE).put(referenceBlob, profile.id);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function deleteClonedVoice(voiceId: string): Promise<void> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([VOICES_STORE, VOICE_BLOBS_STORE], 'readwrite');
    tx.objectStore(VOICES_STORE).delete(voiceId);
    tx.objectStore(VOICE_BLOBS_STORE).delete(voiceId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getVoiceReferenceBlob(voiceId: string): Promise<Blob | null> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(VOICE_BLOBS_STORE, 'readonly');
    const req = tx.objectStore(VOICE_BLOBS_STORE).get(voiceId);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function listSavedTakes(): Promise<GeneratedTake[]> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TAKES_STORE, 'readonly');
    const req = tx.objectStore(TAKES_STORE).getAll();
    req.onsuccess = () => {
      const items = (req.result as GeneratedTake[]) || [];
      resolve(items.sort((a, b) => b.createdAt - a.createdAt));
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveGeneratedTake(take: GeneratedTake, wavBlob: Blob): Promise<void> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TAKES_STORE, TAKE_BLOBS_STORE], 'readwrite');
    tx.objectStore(TAKES_STORE).put(take);
    tx.objectStore(TAKE_BLOBS_STORE).put(wavBlob, take.id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getTakeAudioBlob(takeId: string): Promise<Blob | null> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TAKE_BLOBS_STORE, 'readonly');
    const req = tx.objectStore(TAKE_BLOBS_STORE).get(takeId);
    req.onsuccess = () => resolve((req.result as Blob) || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteSavedTake(takeId: string): Promise<void> {
  const db = await openStudioDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([TAKES_STORE, TAKE_BLOBS_STORE], 'readwrite');
    tx.objectStore(TAKES_STORE).delete(takeId);
    tx.objectStore(TAKE_BLOBS_STORE).delete(takeId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
