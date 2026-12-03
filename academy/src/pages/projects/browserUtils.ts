/** Browser-only helpers for the projects pages: clipboard, downloads, screenshot resizing, submission writes. */
import type { Project } from '../../content/types';
import { getProgress, progress, type ProjectSubmission } from '../../state';
import { MAX_SCREENSHOT_BYTES, MAX_SCREENSHOT_EDGE, dataUrlBytes, fitWithin } from './projectModel';

export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the textarea fallback */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

export function downloadFile(filename: string, text: string, mime = 'text/plain'): void {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('This file is not an image the browser can read.'));
    };
    img.src = url;
  });
}

/**
 * Resizes an image file to at most 1280 px on its long edge and encodes it as JPEG, lowering the quality
 * (then the size) until the data URL is at most 500 KB.
 */
export async function imageToJpegDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name || 'This file'} is not an image.`);
  const img = await loadImage(file);
  let { width, height } = fitWithin(img.naturalWidth || img.width, img.naturalHeight || img.height, MAX_SCREENSHOT_EDGE);
  const canvas = document.createElement('canvas');
  for (let shrink = 0; shrink < 6; shrink++) {
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Image processing is not available in this browser.');
    ctx.fillStyle = '#ffffff'; // JPEG has no alpha: flatten transparent PNGs onto white
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    for (const quality of [0.85, 0.72, 0.6, 0.48, 0.36]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.startsWith('data:image/jpeg') && dataUrlBytes(url) <= MAX_SCREENSHOT_BYTES) return url;
    }
    width = Math.max(1, Math.round(width * 0.8));
    height = Math.max(1, Math.round(height * 0.8));
  }
  throw new Error('Could not compress this image under 500 KB. Try a smaller screenshot.');
}

/** Merge `patch` into the saved submission (or a fresh one) and persist it. The store never moves a status backwards. */
export function writeSubmission(
  project: Pick<Project, 'id' | 'technologies'>,
  patch: Partial<Omit<ProjectSubmission, 'projectId' | 'updatedAt'>>,
): void {
  const prev = getProgress().projects[project.id];
  progress.saveProject({
    projectId: project.id,
    status: prev?.status ?? 'in-progress',
    description: prev?.description ?? '',
    repoUrl: prev?.repoUrl,
    screenshots: prev?.screenshots ?? [],
    checklist: prev?.checklist ?? {},
    autogradeScore: prev?.autogradeScore,
    technologies: prev?.technologies ?? project.technologies,
    ...patch,
  });
}
