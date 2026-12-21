// @flow
import { type I18n as I18nType } from '@lingui/core';
import optionalRequire from '../../Utils/OptionalRequire';
import { localHTML5ExportPipeline } from '../LocalExporters/LocalHTML5Export';
import { makeProjectWithSpriteAtlases } from '../SpriteAtlases/ProjectWithSpriteAtlases';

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

  const updateStepProgress = (count: number, total: number) => {};
  // The exported game reads the frames of each Sprite object from an atlas.
  const projectWithSpriteAtlases = await makeProjectWithSpriteAtlases(
    project,
    updateStepProgress
  );
  try {
    const context = {
      project: projectWithSpriteAtlases.project,
      exportState: { outputDir: resolvedOutputDir },
      updateStepProgress,
      i18n,
    };

    const preparedExporter = await localHTML5ExportPipeline.prepareExporter(
      context
    );
    const exportOutput = await localHTML5ExportPipeline.launchExport(
      context,
      preparedExporter,
      null
    );
    const resourcesDownloadOutput = await localHTML5ExportPipeline.launchResourcesDownload(
      context,
      exportOutput
    );
    await localHTML5ExportPipeline.launchCompression(
      context,
      resourcesDownloadOutput
    );
  } finally {
    projectWithSpriteAtlases.dispose();
  }

  return { outputDir: resolvedOutputDir };
};
