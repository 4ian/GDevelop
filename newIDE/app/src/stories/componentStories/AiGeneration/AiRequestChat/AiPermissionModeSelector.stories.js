// @flow
import * as React from 'react';
import paperDecorator from '../../../PaperDecorator';
import AiPermissionModeSelector from '../../../../AiGeneration/AiRequestChat/AiPermissionModeSelector';
import { type AiPermissionMode } from '../../../../AiGeneration/AiPermissionMode';

export default {
  title: 'EditorFunctions/AiPermissionModeSelector',
  component: AiPermissionModeSelector,
  decorators: [paperDecorator],
};

export const Default = (): React.Node => {
  const [
    aiPermissionMode,
    setAiPermissionMode,
  ] = React.useState<AiPermissionMode>('auto-edit');
  return (
    <div style={{ display: 'flex' }}>
      <AiPermissionModeSelector
        aiPermissionMode={aiPermissionMode}
        onChoose={setAiPermissionMode}
      />
    </div>
  );
};
