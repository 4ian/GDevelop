// @flow

export type ExtensionEditorReloadMode = {|
  shouldHotReloadEditor: boolean,
  shouldHardReloadEditor: boolean,
|};

export const getExtensionSourceFilesSignature = (
  extension: ?gdEventsFunctionsExtension
): string => {
  if (!extension) return '';
  const sourceFiles = extension.getAllSourceFiles();
  const entries = [];
  for (let i = 0; i < sourceFiles.size(); i++) {
    const sourceFile = sourceFiles.at(i);
    entries.push(
      `${sourceFile.getIncludePosition()}:${sourceFile.getResourceName()}`
    );
  }
  return entries.join('\n');
};

export const getExtensionEditorReloadMode = ({
  extension,
  previousSourceFilesSignature,
}: {|
  extension: ?gdEventsFunctionsExtension,
  previousSourceFilesSignature: string,
|}): ExtensionEditorReloadMode => {
  const currentSourceFilesSignature = getExtensionSourceFilesSignature(
    extension
  );
  if (currentSourceFilesSignature !== previousSourceFilesSignature) {
    return {
      shouldHotReloadEditor: true,
      shouldHardReloadEditor: true,
    };
  }
  if (!extension) {
    return {
      shouldHotReloadEditor: false,
      shouldHardReloadEditor: false,
    };
  }
  return {
    shouldHotReloadEditor:
      extension.getEventsBasedObjects().getCount() > 0 ||
      extension.getAllSourceFiles().size() > 0,
    shouldHardReloadEditor: false,
  };
};
