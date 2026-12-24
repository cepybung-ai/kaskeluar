/**
 * Menyimpan file di browser dan di APK (lewat folder Documents / menu bagikan).
 */

import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { Browser } from '@capacitor/browser';

export async function saveTextFile(filename, content, mime = 'text/plain') {
  if (Capacitor.isNativePlatform()) {
    // Folder Cache sudah diizinkan untuk dibagikan oleh plugin Share secara bawaan.
    // Menu bagikan Android dipakai untuk menyimpan berkas ke Files, Drive, WhatsApp, dan lain-lain.
    const written = await Filesystem.writeFile({
      path: filename,
      data: content,
      directory: Directory.Cache,
      encoding: Encoding.UTF8,
      recursive: true,
    });

    await Share.share({
      title: filename,
      dialogTitle: 'Simpan atau bagikan file',
      files: [written.uri],
    });

    return { native: true, uri: written.uri };
  }

  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);

  return { native: false };
}

/** Buka tautan di luar aplikasi. Dipakai untuk wa.me. */
export function openExternalUrl(url) {
  if (Capacitor.isNativePlatform()) {
    return Browser.open({ url });
  }

  window.open(url, '_blank', 'noopener');
  return Promise.resolve();
}
