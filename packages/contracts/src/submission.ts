import { initContract } from '@ts-rest/core';
import {
  createPaperSchema,
  updatePaperSchema,
  paperSchema,
  paperListSchema,
  paperListQuerySchema,
  paperSummaryListSchema,
  authorshipInputSchema,
  authorshipSchema,
  updateAuthorshipSchema,
  reorderAuthorshipsSchema,
  revisionNoteDraftSchema,
  revisionNoteDraftResponseSchema,
  initiateVersionSchema,
  initiateVersionResponseSchema,
  completeVersionSchema,
  paperVersionSchema,
  presignedDownloadSchema,
  submitPaperResponseSchema,
  withdrawPaperSchema,
  problemEnvelopeSchema,
} from '@openconferences/schemas';
import { z } from 'zod';

const c = initContract();

const conferencePaperParams = z.object({
  conferenceId: z.string().uuid(),
});

const paperParams = z.object({
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
});

const authorshipParams = z.object({
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
  authorshipId: z.string().uuid(),
});

const versionParams = z.object({
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
  versionId: z.string().uuid(),
});

export const submissionContract = c.router({
  listPapers: {
    method: 'GET',
    path: '/conferences/:conferenceId/papers',
    pathParams: conferencePaperParams,
    query: paperListQuerySchema,
    responses: {
      200: paperListSchema,
      401: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'List papers for a conference',
  },
  listPaperSummaries: {
    method: 'GET',
    path: '/conferences/:conferenceId/paper-summaries',
    pathParams: conferencePaperParams,
    query: paperListQuerySchema,
    responses: {
      200: paperSummaryListSchema,
      401: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'List the papers of a conference with only the fields a list needs',
  },
  createPaper: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers',
    pathParams: conferencePaperParams,
    body: createPaperSchema,
    responses: {
      201: paperSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Create a draft paper',
  },
  getPaper: {
    method: 'GET',
    path: '/conferences/:conferenceId/papers/:paperId',
    pathParams: paperParams,
    responses: {
      200: paperSchema,
      401: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'Get paper by id',
  },
  changePaperTrack: {
    method: 'PATCH',
    path: '/conferences/:conferenceId/papers/:paperId/track',
    pathParams: paperParams,
    body: z
      .object({ trackId: z.string().uuid(), version: z.number().int().nonnegative() })
      .strict(),
    responses: {
      200: z.object({ trackId: z.string().uuid(), version: z.number().int() }),
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Change the track of a submitted paper',
  },
  updatePaper: {
    method: 'PATCH',
    path: '/conferences/:conferenceId/papers/:paperId',
    pathParams: paperParams,
    body: updatePaperSchema,
    responses: {
      200: paperSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Update draft paper metadata',
  },
  addAuthorship: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers/:paperId/authorships',
    pathParams: paperParams,
    body: authorshipInputSchema,
    responses: {
      201: authorshipSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Add an author to a paper',
  },
  reorderAuthorships: {
    method: 'PATCH',
    path: '/conferences/:conferenceId/papers/:paperId/authorships/reorder',
    pathParams: paperParams,
    body: reorderAuthorshipsSchema,
    responses: {
      200: z.object({ data: z.array(authorshipSchema) }),
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'Reorder authorship list',
  },
  updateAuthorship: {
    method: 'PATCH',
    path: '/conferences/:conferenceId/papers/:paperId/authorships/:authorshipId',
    pathParams: authorshipParams,
    body: updateAuthorshipSchema,
    responses: {
      200: authorshipSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Update an author affiliation on a draft paper',
  },
  setCorrespondingAuthor: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers/:paperId/authorships/:authorshipId/corresponding',
    pathParams: authorshipParams,
    body: c.noBody(),
    responses: {
      200: z.array(authorshipSchema),
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary:
      'Make one author of a draft paper the corresponding author, in place of the current one',
  },
  getRevisionNoteDraft: {
    method: 'GET',
    path: '/conferences/:conferenceId/papers/:paperId/revision-note',
    pathParams: paperParams,
    responses: {
      200: revisionNoteDraftResponseSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'The note an author has written so far about a revision not yet uploaded',
  },
  saveRevisionNoteDraft: {
    method: 'PUT',
    path: '/conferences/:conferenceId/papers/:paperId/revision-note',
    pathParams: paperParams,
    body: revisionNoteDraftSchema,
    responses: {
      200: revisionNoteDraftResponseSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
      422: problemEnvelopeSchema,
    },
    summary: 'Save the note about a revision before the revised PDF is uploaded',
  },
  removeAuthorship: {
    method: 'DELETE',
    path: '/conferences/:conferenceId/papers/:paperId/authorships/:authorshipId',
    pathParams: authorshipParams,
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'Remove an author from a paper',
  },
  initiateVersion: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers/:paperId/versions/initiate',
    pathParams: paperParams,
    body: initiateVersionSchema,
    responses: {
      200: initiateVersionResponseSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
      422: problemEnvelopeSchema,
    },
    summary: 'Get presigned upload URL for a paper version',
  },
  completeVersion: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers/:paperId/versions/complete',
    pathParams: paperParams,
    body: completeVersionSchema,
    responses: {
      201: paperVersionSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
      422: problemEnvelopeSchema,
    },
    summary: 'Finalize upload and enqueue AV scan',
  },
  submitPaper: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers/:paperId/submit',
    pathParams: paperParams,
    body: c.noBody(),
    responses: {
      200: submitPaperResponseSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Submit paper (DRAFT → SUBMITTED)',
  },
  withdrawPaper: {
    method: 'POST',
    path: '/conferences/:conferenceId/papers/:paperId/withdraw',
    pathParams: paperParams,
    body: withdrawPaperSchema,
    responses: {
      200: submitPaperResponseSchema,
      400: problemEnvelopeSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Withdraw a submitted paper',
  },
  deletePaper: {
    method: 'DELETE',
    path: '/conferences/:conferenceId/papers/:paperId',
    pathParams: paperParams,
    body: c.noBody(),
    responses: {
      204: c.noBody(),
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
      409: problemEnvelopeSchema,
    },
    summary: 'Delete a draft paper',
  },
  downloadVersion: {
    method: 'GET',
    path: '/conferences/:conferenceId/papers/:paperId/versions/:versionId/download',
    pathParams: versionParams,
    query: z.object({ disposition: z.enum(['attachment', 'inline']).optional() }),
    responses: {
      200: presignedDownloadSchema,
      401: problemEnvelopeSchema,
      403: problemEnvelopeSchema,
      404: problemEnvelopeSchema,
    },
    summary: 'Get presigned download URL for a clean version',
  },
});

export type SubmissionContract = typeof submissionContract;
