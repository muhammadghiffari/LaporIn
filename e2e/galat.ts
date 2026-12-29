import { expect, type Page } from '@playwright/test';

const galat: string[] = [];

/** Kesalahan yang tidak ditangkap dan layar "Terjadi Kesalahan" dicatat bersama sebabnya. */
export function pantau(page: Page): Page {
  page.on('pageerror', (e) => galat.push(`${page.url()} ${e.stack}`));
  page.on('console', (pesan) => { if (pesan.text().startsWith('ErrorBoundary')) galat.push(`${page.url()} ${pesan.text()}`); });
  return page;
}

export const tanpaGalat = () => expect(galat.splice(0)).toEqual([]);
