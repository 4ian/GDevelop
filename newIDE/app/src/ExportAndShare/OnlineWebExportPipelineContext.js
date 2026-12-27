// @flow
import * as React from 'react';
import { type ExportPipeline } from './ExportPipeline.flow';

/**
 * The pipeline building a game for the web with the online services, which
 * is not the same in the desktop app and in the web app.
 */
const OnlineWebExportPipelineContext: React.Context<ExportPipeline<
  any,
  any,
  any,
  any,
  any
> | null> = React.createContext(null);

export default OnlineWebExportPipelineContext;
