import { expect, type Page } from '@playwright/test';
import { emailedCode } from './emails';

/** A name that no earlier run has used. */
export function stamp(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Fills the Create an account page that is already open, and confirms the emailed code. */
export async function createAccount(
  page: Page,
  person: { name: string; email: string; password: string },
  confirm = 'Confirm',
) {
  const started = new Date(Date.now() - 2000);
  await page.getByLabel('Your name').fill(person.name);
  await page.getByLabel('Email').fill(person.email);
  await page.getByLabel('Password').fill(person.password);
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.email_verify', person.email, started));
  await page.getByRole('button', { name: confirm }).click();
}

/** Signs in someone whose role needs the emailed code, and lands on Home. */
export async function signInWithCode(page: Page, email: string, password: string) {
  const asked = new Date(Date.now() - 2000);
  await page.goto('/account/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Enter the code we emailed you' })).toBeVisible();
  await page
    .getByLabel('Code', { exact: true })
    .fill(await emailedCode('auth.mfa_otp', email, asked));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();
}

/** Signs in someone who is not asked for a code, and lands on Home. */
export async function signIn(page: Page, email: string, password: string) {
  await page.goto('/account/sign-in');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Your conferences' })).toBeVisible();
}

/** The smallest file a PDF reader accepts. */
export const PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n' +
    '2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n' +
    '3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n' +
    'trailer<</Root 1 0 R>>\n%%EOF\n',
);
