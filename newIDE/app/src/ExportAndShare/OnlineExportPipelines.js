// @flow
import { type BuildType } from '../Utils/GDevelopServices/Build';
import { type ExportPipeline } from './ExportPipeline.flow';

type AnyExportPipeline = ExportPipeline<any, any, any, any, any>;

/**
 * The pipelines launching an online build for Android and for desktop are
 * not the same in the desktop app and in the web app: the exporters of the
 * app which is loaded give theirs here, for what builds a game without the
 * Share dialog (the AI agents). The one for the web is given by
 * `OnlineWebExportPipelineContext`.
 */
let onlineExportPipelines: Array<AnyExportPipeline> = [];

export const setOnlineExportPipelines = (
  exportPipelines: Array<AnyExportPipeline>
) => {
  onlineExportPipelines = exportPipelines;
};

export const getOnlineExportPipeline = (
  buildType: BuildType
): AnyExportPipeline | null =>
  onlineExportPipelines.find(
    ({ onlineBuildType }) => onlineBuildType === buildType
  ) || null;
