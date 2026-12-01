/**
 * @flow
 * @jest-environment jsdom
 */
import * as React from 'react';
import { createRoot } from 'react-dom/client';
import { act } from 'react-dom/test-utils';
import { I18nProvider } from '@lingui/react';
import { ResourceUsagesList } from './ResourceUsagesList';

jest.mock('../../ObjectsRendering/ObjectsRenderingService', () => ({
  __esModule: true,
  default: {
    getThumbnail: () => 'fake-thumbnail.png',
  },
}));

const gd: libGDevelop = global.gd;

const addNewAnimationWithImageToSpriteObject = (
  object: gdObject,
  imageName: string
) => {
  const spriteObject = gd.asSpriteConfiguration(object.getConfiguration());
  const animations = spriteObject.getAnimations();

  const animation = new gd.Animation();
  animation.setDirectionsCount(1);
  const sprite = new gd.Sprite();
  sprite.setImageName(imageName);
  animation.getDirection(0).addSprite(sprite);
  animations.addAnimation(animation);
};

describe('ResourceUsagesList', () => {
  let container: ?HTMLDivElement = null;
  let root: any = null;

  beforeEach(() => {
    const newContainer = document.createElement('div');
    if (document.body) {
      document.body.appendChild(newContainer);
    }
    container = newContainer;
    root = createRoot(newContainer);
  });

  afterEach(() => {
    const currentContainer = container;
    const currentRoot = root;
    if (currentRoot) {
      act(() => {
        currentRoot.unmount();
      });
      root = null;
    }
    if (currentContainer) {
      currentContainer.remove();
      container = null;
    }
  });

  it('is collapsed by default, shows the item count in the header, and selects the target object when navigating', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resource = new gd.ImageResource();
    resource.setName('hero.png');
    resource.setFile('hero.png');
    project.getResourcesManager().addResource(resource);
    resource.delete();
    const projectResource = project
      .getResourcesManager()
      .getResource('hero.png');

    const globalHero = project
      .getObjects()
      .insertNewObject(project, 'Sprite', 'GlobalHero', 0);
    addNewAnimationWithImageToSpriteObject(globalHero, 'hero.png');

    const scene = project.insertNewLayout('Level1', 0);
    const scenePlayer = scene
      .getObjects()
      .insertNewObject(project, 'Sprite', 'Player', 0);
    addNewAnimationWithImageToSpriteObject(scenePlayer, 'hero.png');

    const extension = project.insertNewEventsFunctionsExtension('MyExt', 0);
    extension.setFullName('My Extension');
    const customObject = extension
      .getEventsBasedObjects()
      .insertNew('HeroButton', 0);
    customObject.setFullName('Hero Button');
    const darkVariant = customObject
      .getVariants()
      .insertNewVariant('DarkTheme', 0);
    const variantChild = darkVariant
      .getObjects()
      .insertNewObject(project, 'Sprite', 'DarkIconSprite', 0);
    addNewAnimationWithImageToSpriteObject(variantChild, 'hero.png');

    const onOpenLayout: JestMockFn<any, any> = jest.fn();
    const onOpenCustomObjectEditor: JestMockFn<any, any> = jest.fn();

    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;

    act(() => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ResourceUsagesList
            project={project}
            resources={[projectResource]}
            onOpenLayout={onOpenLayout}
            onOpenCustomObjectEditor={onOpenCustomObjectEditor}
          />
        </I18nProvider>
      );
    });

    const summaryButton = rootContainer.querySelector(
      '[role="button"][aria-expanded]'
    );
    expect(summaryButton).not.toBeNull();
    if (!summaryButton) throw new Error('Missing accordion summary.');

    // Collapsed by default, with count visible without expanding
    expect(summaryButton.getAttribute('aria-expanded')).toBe('false');
    expect(summaryButton.textContent).toContain('Objects using this resource');
    expect(summaryButton.textContent).toContain('3');
    expect(rootContainer.textContent).not.toContain('Player');

    // Expand section
    act(() => {
      summaryButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(summaryButton.getAttribute('aria-expanded')).toBe('true');
    expect(rootContainer.textContent).toContain('GlobalHero');
    expect(rootContainer.textContent).toContain('Player');
    expect(rootContainer.textContent).toContain('DarkIconSprite');

    // Click scene object usage -> navigates to scene and selects Player
    const listItems = Array.from(
      rootContainer.querySelectorAll('.MuiListItem-button')
    );
    const playerItem = listItems.find(item =>
      item.textContent.includes('Player')
    );
    expect(playerItem).toBeDefined();
    act(() => {
      if (playerItem) {
        playerItem.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      }
    });
    expect(onOpenLayout).toHaveBeenCalledWith('Level1', {
      openEventsEditor: false,
      openSceneEditor: true,
      focusWhenOpened: 'scene',
      selectedObjectName: 'Player',
    });

    // Click global object usage -> navigates to the first scene and selects GlobalHero
    const globalHeroItem = listItems.find(item =>
      item.textContent.includes('GlobalHero')
    );
    expect(globalHeroItem).toBeDefined();
    act(() => {
      if (globalHeroItem) {
        globalHeroItem.dispatchEvent(
          new MouseEvent('click', { bubbles: true })
        );
      }
    });
    expect(onOpenLayout).toHaveBeenCalledWith('Level1', {
      openEventsEditor: false,
      openSceneEditor: true,
      focusWhenOpened: 'scene',
      selectedObjectName: 'GlobalHero',
    });

    // Click custom object usage -> navigates to custom object variant and selects DarkIconSprite
    const customObjectItem = listItems.find(item =>
      item.textContent.includes('DarkIconSprite')
    );
    expect(customObjectItem).toBeDefined();
    act(() => {
      if (customObjectItem) {
        customObjectItem.dispatchEvent(
          new MouseEvent('click', { bubbles: true })
        );
      }
    });
    expect(onOpenCustomObjectEditor).toHaveBeenCalledWith(
      extension,
      customObject,
      'DarkTheme',
      { selectedObjectName: 'DarkIconSprite' }
    );

    project.delete();
  });

  it('shows 0 in the collapsed header when no object uses the resource', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resource = new gd.ImageResource();
    resource.setName('unused.png');
    resource.setFile('unused.png');
    project.getResourcesManager().addResource(resource);
    resource.delete();
    const projectResource = project
      .getResourcesManager()
      .getResource('unused.png');

    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;

    act(() => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ResourceUsagesList project={project} resources={[projectResource]} />
        </I18nProvider>
      );
    });

    const summaryButton = rootContainer.querySelector(
      '[role="button"][aria-expanded]'
    );
    expect(summaryButton).not.toBeNull();
    if (!summaryButton) throw new Error('Missing accordion summary.');

    expect(summaryButton.getAttribute('aria-expanded')).toBe('false');
    expect(summaryButton.textContent).toContain('0');

    act(() => {
      summaryButton.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(rootContainer.textContent).toContain('Not used by any object.');

    project.delete();
  });

  it('shows the events using the resource and navigates to them', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resource = new gd.AudioResource();
    resource.setName('jump.ogg');
    resource.setFile('jump.ogg');
    project.getResourcesManager().addResource(resource);
    resource.delete();
    const projectResource = project
      .getResourcesManager()
      .getResource('jump.ogg');

    const scene = project.insertNewLayout('Level1', 0);
    const event = scene
      .getEvents()
      .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
    const action = new gd.Instruction();
    action.setType('PlaySound');
    action.setParametersCount(5);
    action.setParameter(1, 'jump.ogg');
    gd.asStandardEvent(event)
      .getActions()
      .insert(action, 0);
    action.delete();

    const onNavigateToEventFromGlobalSearch: JestMockFn<any, any> = jest.fn();

    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;

    act(() => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ResourceUsagesList
            project={project}
            resources={[projectResource]}
            onNavigateToEventFromGlobalSearch={
              onNavigateToEventFromGlobalSearch
            }
          />
        </I18nProvider>
      );
    });

    const eventsSummaryButton = Array.from(
      rootContainer.querySelectorAll('[role="button"][aria-expanded]')
    ).find(button => button.textContent.includes('Events using this resource'));
    if (!eventsSummaryButton) throw new Error('Missing events accordion.');
    expect(eventsSummaryButton.textContent).toContain('1');

    act(() => {
      eventsSummaryButton.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    const sceneEventsItem = Array.from(
      rootContainer.querySelectorAll('.MuiListItem-button')
    ).find(item => item.textContent.includes('Level1'));
    if (!sceneEventsItem) throw new Error('Missing scene events item.');
    expect(sceneEventsItem.textContent).toContain('Scene events (1)');

    act(() => {
      sceneEventsItem.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(onNavigateToEventFromGlobalSearch).toHaveBeenCalledWith({
      locationType: 'layout',
      name: 'Level1',
      eventPath: [0],
      highlightedEventPaths: [[0]],
      searchText: 'jump.ogg',
      searchFilterParams: {
        matchCase: true,
        searchInConditions: true,
        searchInActions: true,
        searchInEventStrings: false,
        searchInInstructionNames: false,
      },
    });

    project.delete();
  });

  it('shows the other usages and navigates to them', () => {
    const extension = new gd.PlatformExtension();
    extension.setExtensionInformation(
      'ResourceUsagesListTestEffects',
      'Resource usages list test effects',
      '',
      '',
      'MIT'
    );
    extension
      .addEffect('EffectWithTexture')
      .getProperties()
      .getOrCreate('texture')
      .setType('resource')
      .addExtraInfo('image');
    gd.JsPlatform.get().addNewExtension(extension);
    extension.delete();

    const project = gd.ProjectHelper.createNewGDJSProject();
    const resource = new gd.ImageResource();
    resource.setName('texture.png');
    resource.setFile('texture.png');
    project.getResourcesManager().addResource(resource);
    resource.delete();
    const projectResource = project
      .getResourcesManager()
      .getResource('texture.png');
    const scene = project.insertNewLayout('Level1', 0);
    const effect = scene
      .getLayer('')
      .getEffects()
      .insertNewEffect('Waves', 0);
    effect.setEffectType('ResourceUsagesListTestEffects::EffectWithTexture');
    effect.setStringParameter('texture', 'texture.png');
    project.getLoadingScreen().setBackgroundImageResourceName('texture.png');

    const onOpenLayout: JestMockFn<any, any> = jest.fn();
    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;

    act(() => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ResourceUsagesList
            project={project}
            resources={[projectResource]}
            onOpenLayout={onOpenLayout}
          />
        </I18nProvider>
      );
    });

    const otherUsagesSummaryButton = Array.from(
      rootContainer.querySelectorAll('[role="button"][aria-expanded]')
    ).find(button => button.textContent.includes('Other usages'));
    if (!otherUsagesSummaryButton)
      throw new Error('Missing other usages accordion.');
    expect(otherUsagesSummaryButton.textContent).toContain('2');

    act(() => {
      otherUsagesSummaryButton.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    expect(rootContainer.textContent).toContain(
      'Effect of the base layer of the scene Level1'
    );
    expect(rootContainer.textContent).toContain('Loading screen');
    // Only the layer effect is linked to an editor, not the loading screen.
    const linkButtons = rootContainer.querySelectorAll(
      '[aria-label="open link"]'
    );
    expect(linkButtons.length).toBe(1);
    const layerEffectItem = Array.from(
      rootContainer.querySelectorAll('.MuiListItem-container')
    ).find(item => item.textContent.includes('Waves'));
    if (!layerEffectItem) throw new Error('Missing layer effect item.');

    const layerEffectLinkButton = layerEffectItem.querySelector(
      '[aria-label="open link"]'
    );
    if (!layerEffectLinkButton) throw new Error('Missing layer effect link.');
    act(() => {
      layerEffectLinkButton.dispatchEvent(
        new MouseEvent('click', { bubbles: true })
      );
    });
    expect(onOpenLayout).toHaveBeenCalledWith('Level1', {
      openEventsEditor: false,
      openSceneEditor: true,
      focusWhenOpened: 'scene',
    });

    project.delete();
  });

  it('does not show other usages when there are none', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    const resource = new gd.ImageResource();
    resource.setName('unused.png');
    resource.setFile('unused.png');
    project.getResourcesManager().addResource(resource);
    resource.delete();
    const projectResource = project
      .getResourcesManager()
      .getResource('unused.png');

    if (!container) throw new Error('Missing test container.');
    const rootContainer = container;
    act(() => {
      root.render(
        <I18nProvider language="en" catalogs={{ en: { messages: {} } }}>
          <ResourceUsagesList project={project} resources={[projectResource]} />
        </I18nProvider>
      );
    });

    expect(rootContainer.textContent).toContain('Objects using this resource');
    expect(rootContainer.textContent).toContain('Events using this resource');
    expect(rootContainer.textContent).not.toContain('Other usages');

    project.delete();
  });
});
