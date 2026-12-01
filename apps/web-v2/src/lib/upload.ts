import { api, expectStatus } from './browser-api';

/** Sends the file straight to storage, reporting how far it has got. */
export function putFile(
  url: string,
  file: File,
  contentType: string,
  onProgress: (done: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', url);
    request.setRequestHeader('Content-Type', contentType);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () =>
      request.status >= 200 && request.status < 300 ? resolve() : reject(new Error('upload'));
    request.onerror = () => reject(new Error('upload'));
    request.send(file);
  });
}

/**
 * Uploads a PDF as a new version of a paper: asks the API where to send it,
 * sends it to storage, then tells the API it has arrived. The file is checked
 * for viruses afterwards, so the caller reloads the paper to follow that.
 */
export async function uploadPaperPdf(input: {
  conferenceId: string;
  paperId: string;
  kind: 'SUBMISSION' | 'REVISION' | 'CAMERA_READY';
  file: File;
  note?: string;
  onProgress: (done: number) => void;
}): Promise<void> {
  const params = { conferenceId: input.conferenceId, paperId: input.paperId };
  const started = expectStatus(
    await api.submission.initiateVersion({
      params,
      body: {
        kind: input.kind,
        originalFilename: input.file.name.slice(0, 255),
        contentType: 'application/pdf',
        sizeBytes: input.file.size,
      },
    }),
    200,
    "We couldn't start the upload.",
  );
  await putFile(started.uploadUrl, input.file, 'application/pdf', input.onProgress);
  expectStatus(
    await api.submission.completeVersion({
      params,
      body: {
        objectKey: started.objectKey,
        kind: input.kind,
        ...(input.note?.trim() ? { note: input.note.trim() } : {}),
      },
    }),
    201,
    "We couldn't finish the upload.",
  );
}
