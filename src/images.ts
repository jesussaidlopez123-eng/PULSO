import type { ImageRef } from './logic';

const DB_NAME = 'pulso-images';
const STORE = 'files';

type StoredImage = ImageRef & { dataUrl: string };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function saveActivityImage(file: File): Promise<ImageRef> {
  const dataUrl = await compressImage(file);
  const image: StoredImage = { id: crypto.randomUUID(), name: file.name || 'imagen', dataUrl };
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(image);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
  return { id: image.id, name: image.name };
}

export async function loadActivityImage(id: string): Promise<string | null> {
  const db = await openDb();
  const image = await new Promise<StoredImage | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const request = tx.objectStore(STORE).get(id);
    request.onsuccess = () => resolve(request.result as StoredImage | undefined);
    request.onerror = () => reject(request.error);
  });
  db.close();
  return image?.dataUrl ?? null;
}

export async function deleteActivityImage(id: string): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const source = new Image();
      source.onerror = () => reject(new Error('No se pudo leer la imagen.'));
      source.onload = () => {
        const max = 1280;
        const scale = Math.min(1, max / Math.max(source.width, source.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(source.width * scale));
        canvas.height = Math.max(1, Math.round(source.height * scale));
        const context = canvas.getContext('2d');
        if (!context) {
          reject(new Error('No se pudo guardar la imagen.'));
          return;
        }
        context.drawImage(source, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      source.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
