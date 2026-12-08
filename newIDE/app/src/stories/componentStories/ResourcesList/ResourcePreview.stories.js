// @flow
import * as React from 'react';
import paperDecorator from '../../PaperDecorator';
import { testProject } from '../../GDevelopJsInitializerDecorator';
import ResourcesLoader from '../../../ResourcesLoader';
import ResourcePreview from '../../../ResourcesList/ResourcePreview';
import SpinePreview from '../../../ResourcesList/ResourcePreview/SpinePreview';
import { type SpinePreviewEnvironment } from '../../../ResourcesList/ResourcePreview/SpinePreviewCore';
import FixedHeightFlexContainer from '../../FixedHeightFlexContainer';

export default {
  title: 'ResourcesList/ResourcePreview',
  component: ResourcePreview,
  decorators: [paperDecorator],
};

const createProceduralSpineStoryEnvironment = ({
  version = '4.2.22',
}: {|
  version?: string,
|} = {}): SpinePreviewEnvironment<gdProject> => {
  const skinColors: { [string]: string } = {
    default: '#5ec5ff',
    gold: '#ffca3a',
    ruby: '#ff5964',
  };

  return {
    getSpineData: async () => ({
      aliases: {
        skeletonAlias: 'character.json',
        atlasAlias: 'character.atlas',
      },
      loadingError: null,
      loadingErrorReason: null,
    }),
    createSpine: async () => {
      let currentSkin = 'default';
      let currentAnimation = 'idle';
      let entry = { trackTime: 0, loop: true };

      return {
        autoUpdate: true,
        skeleton: {
          data: {
            version,
            width: 240,
            height: 280,
            animations: [
              { name: 'idle', duration: 1.6 },
              { name: 'win', duration: 2.0 },
              { name: 'jump', duration: 0.9 },
            ],
            skins: [
              { name: 'default', getAttachments: () => [{}] },
              { name: 'gold', getAttachments: () => [{}] },
              { name: 'ruby', getAttachments: () => [{}] },
            ],
            defaultSkin: { name: 'default', getAttachments: () => [{}] },
          },
          setSkinByName: (name: string) => {
            currentSkin = name;
          },
          setSlotsToSetupPose: () => {},
        },
        state: {
          setAnimation: (_track: number, name: string, loop: boolean) => {
            currentAnimation = name;
            entry = { trackTime: 0, loop };
            return entry;
          },
        },
        update: (dt: number) => {
          entry.trackTime += dt;
        },
        getLocalBounds: () => ({
          x: -120,
          y: -160,
          width: 240,
          height: 280,
        }),
        destroy: () => {},
        _getRenderSnapshot: () => ({
          skinColor: skinColors[currentSkin] || '#5ec5ff',
          animation: currentAnimation,
          time: entry.trackTime,
        }),
      };
    },
    createContainer: () => {
      const state = {
        scaleX: 1,
        scaleY: 1,
        x: 0,
        y: 0,
        child: (null: any),
      };
      return ({
        scale: {
          set: (x: number, y?: number) => {
            state.scaleX = x;
            state.scaleY = y == null ? x : y;
          },
        },
        position: {
          set: (x: number, y: number) => {
            state.x = x;
            state.y = y;
          },
        },
        addChild: child => {
          state.child = child;
          return child;
        },
        removeChild: child => {
          if (state.child === child) state.child = null;
          return child;
        },
        destroy: () => {
          state.child = null;
        },
        _state: state,
      }: any);
    },
    createRenderer: (width: number, height: number) => {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      return {
        view: canvas,
        resize: (nextWidth: number, nextHeight: number) => {
          canvas.width = nextWidth;
          canvas.height = nextHeight;
          canvas.style.width = `${nextWidth}px`;
          canvas.style.height = `${nextHeight}px`;
        },
        render: (root: any) => {
          const ctx = canvas.getContext('2d');
          if (!ctx || !root || !root._state || !root._state.child) return;
          const { x, y, scaleX, scaleY, child } = root._state;
          const snapshot = child._getRenderSnapshot
            ? child._getRenderSnapshot()
            : { skinColor: '#5ec5ff', animation: 'idle', time: 0 };

          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.save();
          ctx.translate(x, y);
          ctx.scale(scaleX, scaleY);

          const phase = snapshot.time * Math.PI * 2;
          const bounceY =
            snapshot.animation === 'jump'
              ? -Math.abs(Math.sin(phase * 1.1)) * 55
              : Math.sin(phase / 1.6) * 12;
          const pulse =
            snapshot.animation === 'win' ? 1 + Math.sin(phase * 1.5) * 0.18 : 1;

          ctx.scale(pulse, pulse);
          ctx.fillStyle = snapshot.skinColor;
          ctx.strokeStyle = '#1b263b';
          ctx.lineWidth = 4;

          // Body
          ctx.beginPath();
          ctx.arc(0, bounceY - 20, 56, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();

          // Eyes
          ctx.fillStyle = '#1b263b';
          ctx.beginPath();
          ctx.arc(-18, bounceY - 30, 7, 0, Math.PI * 2);
          ctx.arc(18, bounceY - 30, 7, 0, Math.PI * 2);
          ctx.fill();

          ctx.restore();
        },
        destroy: (removeView: boolean) => {
          if (removeView && canvas.parentNode) {
            canvas.parentNode.removeChild(canvas);
          }
        },
      };
    },
    requestFrame: cb => window.requestAnimationFrame(cb),
    cancelFrame: id => window.cancelAnimationFrame(id),
    isDocumentHidden: () => Boolean(document.hidden),
  };
};

export const Image = (): React.Node => (
  <FixedHeightFlexContainer height={300}>
    <ResourcePreview
      project={testProject.project}
      resourceName="icon128.png"
      resourcesLoader={ResourcesLoader}
    />
  </FixedHeightFlexContainer>
);

export const NotExisting = (): React.Node => (
  <FixedHeightFlexContainer height={300}>
    <ResourcePreview
      project={testProject.project}
      resourceName="resource-that-does-not-exists-in-the-project"
      resourcesLoader={ResourcesLoader}
    />
  </FixedHeightFlexContainer>
);

export const Audio = (): React.Node => (
  <FixedHeightFlexContainer height={300}>
    <ResourcePreview
      project={testProject.project}
      resourceName="fake-audio1.mp3"
      resourcesLoader={ResourcesLoader}
    />
  </FixedHeightFlexContainer>
);

export const Spine = (): React.Node => {
  const environment = React.useMemo(
    () => createProceduralSpineStoryEnvironment(),
    []
  );
  return (
    <FixedHeightFlexContainer height={360}>
      <SpinePreview
        project={testProject.project}
        resourceName="character.json"
        environment={environment}
      />
    </FixedHeightFlexContainer>
  );
};

export const SpineLegacyVersionWarning = (): React.Node => {
  const environment = React.useMemo(
    () => createProceduralSpineStoryEnvironment({ version: '3.8.99' }),
    []
  );
  return (
    <FixedHeightFlexContainer height={400}>
      <SpinePreview
        project={testProject.project}
        resourceName="legacy-character.json"
        environment={environment}
      />
    </FixedHeightFlexContainer>
  );
};

export const SpineLoadingError = (): React.Node => {
  const environment = React.useMemo<SpinePreviewEnvironment<gdProject>>(
    () => ({
      ...createProceduralSpineStoryEnvironment(),
      getSpineData: async () => ({
        aliases: null,
        loadingError: new Error('Cannot read properties of undefined'),
        loadingErrorReason: 'spine-resource-loading-error',
      }),
    }),
    []
  );
  return (
    <FixedHeightFlexContainer height={320}>
      <SpinePreview
        project={testProject.project}
        resourceName="broken-spine.json"
        environment={environment}
      />
    </FixedHeightFlexContainer>
  );
};
