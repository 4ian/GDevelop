// @flow

import { removeExtensionFromFileName, sanitizeFilename } from './Filename';

describe('Filename', () => {
  describe('sanitizeFilename', () => {
    test('sanitize filenames', () => {
      expect(sanitizeFilename('test.png')).toBe('test.png');
      expect(sanitizeFilename('test123.png')).toBe('test123.png');
      expect(sanitizeFilename('testé.png')).toBe('testé.png');
      expect(sanitizeFilename('testé 汉字.png')).toBe('testé 汉字.png');
      expect(sanitizeFilename('testé 汉字')).toBe('testé 汉字');
      expect(sanitizeFilename('../testé 汉字.png')).toBe('.._testé 汉字.png');
      expect(sanitizeFilename('../\ntesté** 汉字.png')).toBe(
        '..__testé__ 汉字.png'
      );
      expect(sanitizeFilename('..')).toBe('_');
      expect(sanitizeFilename('.')).toBe('_');
    });
  });

  describe('removeExtensionFromFileName', () => {
    test('remove only the last extension', () => {
      expect(removeExtensionFromFileName('test.png')).toBe('test');
      expect(removeExtensionFromFileName('test.1.png')).toBe('test.1');
      expect(removeExtensionFromFileName('test')).toBe('test');
      expect(removeExtensionFromFileName('')).toBe('');
    });
  });
});
