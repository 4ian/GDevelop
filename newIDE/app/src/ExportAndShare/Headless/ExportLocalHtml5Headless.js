// @flow
import { type I18n as I18nType } from '@lingui/core';
import optionalRequire from '../../Utils/OptionalRequire';
import { localHTML5ExportPipeline } from '../LocalExporters/LocalHTML5Export';
import { runExportPipeline } from '../RunExportPipeline';

const path = optionalRequire('path');

const DEFAULT_BUILD_FOLDER_NAME = 'build';

export const resolveHtml5OutputDir = (project: gdProject): string => {
  const stored = project.getLastCompilationDirectory();
  if (stored) return stored;

  if (!path) {
    throw new Error(
      'Cannot derive a default build folder: Node "path" module is not available (this requires Electron / Node).'
    );
  }
  const projectFile = project.getProjectFile();
  if (!projectFile) {
    throw new Error(
      'Cannot derive a default build folder: project has no file path on disk. Save the project first or pass an explicit outputDir.'
    );
  }
  return path.join(path.dirname(projectFile), DEFAULT_BUILD_FOLDER_NAME);
};

type Options = {|
  project: gdProject,
  i18n: I18nType,
  outputDir?: string,
|};

type Result = {| outputDir: string |};

/** Headless HTML5 export — no UI, no dialogs. */
export const exportLocalHtml5Headless = async ({
  project,
  i18n,
  outputDir,
}: Options): Promise<Result> => {
  const resolvedOutputDir = outputDir || resolveHtml5OutputDir(project);
  project.setLastCompilationDirectory(resolvedOutputDir);

  await runExportPipeline({
    exportPipeline: localHTML5ExportPipeline,
    exportPipelineContext: {
      project,
      exportState: { outputDir: resolvedOutputDir },
      updateStepProgress: () => {},
      i18n,
    },
    authenticatedUser: null,
    ensureExtensionsLoaded: async () => {},
    onStep: () => {},
    payWithCredits: false,
  });

  return { outputDir: resolvedOutputDir };
};
