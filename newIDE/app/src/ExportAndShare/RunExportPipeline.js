// @flow
import { type Build } from '../Utils/GDevelopServices/Build';
import { type AuthenticatedUser } from '../Profile/AuthenticatedUserContext';
import { type BuildStep } from './Builds/BuildStepsProgress';
import {
  type ExportPipeline,
  type ExportPipelineContext,
} from './ExportPipeline.flow';

/**
 * Run the steps of an export pipeline: the export of the project, then, for
 * an online build, its upload and the launch of the build (which is then
 * still pending). It has no interface: the Share dialog and the AI agents
 * both export a game with it.
 */
export const runExportPipeline = async ({
  exportPipeline,
  exportPipelineContext,
  authenticatedUser,
  ensureExtensionsLoaded,
  onStep,
  payWithCredits,
}: {|
  exportPipeline: ExportPipeline<any, any, any, any, any>,
  exportPipelineContext: ExportPipelineContext<any>,
  // Absent for an export without an account: it can't launch an online build.
  authenticatedUser: AuthenticatedUser | null,
  ensureExtensionsLoaded: () => Promise<void>,
  onStep: (step: BuildStep) => void,
  payWithCredits: boolean,
|}): Promise<{| compressionOutput: any, build: Build | null |}> => {
  const { project } = exportPipelineContext;

  onStep('export');
  const preparedExporter = await exportPipeline.prepareExporter(
    exportPipelineContext
  );
  const profile = authenticatedUser ? authenticatedUser.profile : null;
  const fallbackAuthor = profile
    ? { username: profile.username || '', id: profile.id }
    : undefined;

  await ensureExtensionsLoaded();

  const exportOutput = await exportPipeline.launchExport(
    exportPipelineContext,
    preparedExporter,
    fallbackAuthor
  );
  onStep('resources-download');
  const resourcesDownloadOutput = await exportPipeline.launchResourcesDownload(
    exportPipelineContext,
    exportOutput
  );
  onStep('compress');
  const compressionOutput = await exportPipeline.launchCompression(
    exportPipelineContext,
    resourcesDownloadOutput
  );

  const { launchUpload, launchOnlineBuild } = exportPipeline;
  if (!launchUpload || !launchOnlineBuild || !authenticatedUser) {
    return { compressionOutput, build: null };
  }

  onStep('upload');
  const uploadBucketKey = await launchUpload(
    exportPipelineContext,
    compressionOutput
  );
  onStep('waiting-for-build');
  const build = await launchOnlineBuild(
    exportPipelineContext.exportState,
    authenticatedUser,
    uploadBucketKey,
    project.getProjectUuid(),
    {
      gameName: project.getName(),
      gameVersion: project.getVersion(),
    },
    payWithCredits
  );
  return { compressionOutput, build };
};
