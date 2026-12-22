// @flow
import {
  getExtensionSourceFilesSignature,
  getExtensionEditorReloadMode,
} from './ExtensionEditorReloadMode';

const gd: libGDevelop = global.gd;

describe('ExtensionEditorReloadMode', () => {
  it('does not reload the editor for a plain extension without EBOs or source files', () => {
    const extension = new gd.EventsFunctionsExtension();
    const initialSignature = getExtensionSourceFilesSignature(extension);

    expect(
      getExtensionEditorReloadMode({
        extension,
        previousSourceFilesSignature: initialSignature,
      })
    ).toEqual({
      shouldHotReloadEditor: false,
      shouldHardReloadEditor: false,
    });

    extension.delete();
  });

  it('soft hot-reloads the editor when an extension has unchanged source files or EBOs', () => {
    const extension = new gd.EventsFunctionsExtension();
    extension
      .addSourceFile()
      .setResourceName('scripts/helper.js')
      .setIncludePosition('last');
    const signature = getExtensionSourceFilesSignature(extension);

    expect(
      getExtensionEditorReloadMode({
        extension,
        previousSourceFilesSignature: signature,
      })
    ).toEqual({
      shouldHotReloadEditor: true,
      shouldHardReloadEditor: false,
    });

    extension.delete();
  });

  it('hard-reloads the editor when source files are added, repositioned, or removed', () => {
    const extension = new gd.EventsFunctionsExtension();
    const emptySignature = getExtensionSourceFilesSignature(extension);

    extension
      .addSourceFile()
      .setResourceName('scripts/polyfill.js')
      .setIncludePosition('first');
    expect(
      getExtensionEditorReloadMode({
        extension,
        previousSourceFilesSignature: emptySignature,
      })
    ).toEqual({
      shouldHotReloadEditor: true,
      shouldHardReloadEditor: true,
    });

    const withFirstSignature = getExtensionSourceFilesSignature(extension);

    extension
      .getAllSourceFiles()
      .at(0)
      .setIncludePosition('last');
    expect(
      getExtensionEditorReloadMode({
        extension,
        previousSourceFilesSignature: withFirstSignature,
      })
    ).toEqual({
      shouldHotReloadEditor: true,
      shouldHardReloadEditor: true,
    });

    const withLastSignature = getExtensionSourceFilesSignature(extension);

    extension.removeSourceFileAt(0);
    expect(
      getExtensionEditorReloadMode({
        extension,
        previousSourceFilesSignature: withLastSignature,
      })
    ).toEqual({
      shouldHotReloadEditor: true,
      shouldHardReloadEditor: true,
    });

    extension.delete();
  });
});
