import { describe, expect, it } from 'vitest';

import { imageType, kindByName } from './preview';

describe('file preview', () => {
  it('only offers what can be shown without running anything', () => {
    expect(kindByName('Signed quote.PDF')).toBe('pdf');
    expect(kindByName('plan.jpeg')).toBe('image');
    expect(kindByName('tarifs.xlsx')).toBe('sheet');
    expect(kindByName('liste.csv')).toBe('text');
    for (const name of ['page.html', 'logo.svg', 'contrat.docx', 'ancien.xls', 'pdf', 'a.pdf.exe'])
      expect(kindByName(name)).toBeNull();
  });

  it('trusts the bytes, not the name', () => {
    expect(imageType(new Uint8Array([0x89, 0x50, 0x4e, 0x47]))).toBe('image/png');
    expect(imageType(new TextEncoder().encode('<svg onload=x>'))).toBeNull();
    expect(imageType(new Uint8Array())).toBeNull();
  });
});
