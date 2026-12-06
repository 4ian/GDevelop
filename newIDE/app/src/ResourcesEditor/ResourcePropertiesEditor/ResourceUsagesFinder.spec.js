// @flow
import { findResourceUsages } from './ResourceUsagesFinder';

const gd: libGDevelop = global.gd;

const addImageResource = (project: gdProject, name: string) => {
  const resource = new gd.ImageResource();
  resource.setName(name);
  resource.setFile(name);
  project.getResourcesManager().addResource(resource);
  resource.delete();
};

const addAudioResource = (project: gdProject, name: string) => {
  const resource = new gd.AudioResource();
  resource.setName(name);
  resource.setFile(name);
  project.getResourcesManager().addResource(resource);
  resource.delete();
};

const addNewAnimationWithImageToSpriteObject = (
  object: gdObject,
  imageName: string
) => {
  const spriteObject = gd.asSpriteConfiguration(object.getConfiguration());
  const animation = new gd.Animation();
  animation.setDirectionsCount(1);
  const sprite = new gd.Sprite();
  sprite.setImageName(imageName);
  animation.getDirection(0).addSprite(sprite);
  spriteObject.getAnimations().addAnimation(animation);
  sprite.delete();
  animation.delete();
};

const addPlaySoundEvent = (
  project: gdProject,
  eventsList: gdEventsList,
  position: number,
  { soundResourceName, volume }: {| soundResourceName: string, volume: string |}
): gdBaseEvent => {
  const event = eventsList.insertNewEvent(
    project,
    'BuiltinCommonInstructions::Standard',
    position
  );
  const action = new gd.Instruction();
  action.setType('PlaySound');
  action.setParametersCount(5);
  action.setParameter(1, soundResourceName);
  action.setParameter(3, volume);
  gd.asStandardEvent(event)
    .getActions()
    .insert(action, 0);
  action.delete();
  return event;
};

const declareEffectWithResource = () => {
  const extension = new gd.PlatformExtension();
  extension.setExtensionInformation(
    'ResourceUsagesTestEffects',
    'Resource usages test effects',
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
};

describe('ResourceUsagesFinder', () => {
  it('finds nothing for an unused resource or an empty name', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    addImageResource(project, 'unused.png');
    const scene = project.insertNewLayout('MainScene', 0);
    const otherSprite = scene
      .getObjects()
      .insertNewObject(project, 'Sprite', 'OtherObject', 0);
    addNewAnimationWithImageToSpriteObject(otherSprite, 'other.png');

    const emptyUsages = { objectUsages: [], eventsUsages: [], otherUsages: [] };
    expect(findResourceUsages(project, 'unused.png')).toEqual(emptyUsages);
    expect(findResourceUsages(project, '')).toEqual(emptyUsages);

    project.delete();
  });

  it('finds objects across global objects, scenes, and custom objects (default and named variants)', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    addImageResource(project, 'hero.png');

    const globalHero = project
      .getObjects()
      .insertNewObject(project, 'Sprite', 'GlobalHero', 0);
    addNewAnimationWithImageToSpriteObject(globalHero, 'hero.png');

    const scene1 = project.insertNewLayout('Level1', 0);
    const level1Player = scene1
      .getObjects()
      .insertNewObject(project, 'Sprite', 'Player', 0);
    addNewAnimationWithImageToSpriteObject(level1Player, 'hero.png');
    const level1Enemy = scene1
      .getObjects()
      .insertNewObject(project, 'Sprite', 'Enemy', 1);
    addNewAnimationWithImageToSpriteObject(level1Enemy, 'enemy.png');

    const extension = project.insertNewEventsFunctionsExtension('MyExt', 0);
    extension.setFullName('My Extension');
    const customObject = extension
      .getEventsBasedObjects()
      .insertNew('HeroButton', 0);
    customObject.setFullName('Hero Button');
    const defaultChild = customObject
      .getObjects()
      .insertNewObject(project, 'Sprite', 'IconSprite', 0);
    addNewAnimationWithImageToSpriteObject(defaultChild, 'hero.png');
    const darkVariant = customObject
      .getVariants()
      .insertNewVariant('DarkTheme', 0);
    const variantChild = darkVariant
      .getObjects()
      .insertNewObject(project, 'Sprite', 'DarkIconSprite', 0);
    addNewAnimationWithImageToSpriteObject(variantChild, 'hero.png');

    const { objectUsages } = findResourceUsages(project, 'hero.png');

    expect(objectUsages).toEqual([
      { kind: 'global', objectName: 'GlobalHero', object: globalHero },
      {
        kind: 'scene',
        sceneName: 'Level1',
        objectName: 'Player',
        object: level1Player,
      },
      {
        kind: 'custom-object',
        extensionName: 'MyExt',
        extensionFullName: 'My Extension',
        eventsBasedObjectName: 'HeroButton',
        eventsBasedObjectFullName: 'Hero Button',
        variantName: '',
        objectName: 'IconSprite',
        object: defaultChild,
      },
      {
        kind: 'custom-object',
        extensionName: 'MyExt',
        extensionFullName: 'My Extension',
        eventsBasedObjectName: 'HeroButton',
        eventsBasedObjectFullName: 'Hero Button',
        variantName: 'DarkTheme',
        objectName: 'DarkIconSprite',
        object: variantChild,
      },
    ]);

    project.delete();
  });

  it('groups events by scene, external events and extension function', () => {
    const project = gd.ProjectHelper.createNewGDJSProject();
    addAudioResource(project, 'jump.ogg');
    addAudioResource(project, 'other.ogg');

    const scene = project.insertNewLayout('Level1', 0);
    addPlaySoundEvent(project, scene.getEvents(), 0, {
      soundResourceName: 'other.ogg',
      volume: '100',
    });
    const parentEvent = addPlaySoundEvent(project, scene.getEvents(), 1, {
      soundResourceName: 'jump.ogg',
      volume: '100',
    });
    addPlaySoundEvent(project, parentEvent.getSubEvents(), 0, {
      soundResourceName: 'jump.ogg',
      volume: '50',
    });
    // The resource name in a parameter which is not a resource is ignored.
    addPlaySoundEvent(project, scene.getEvents(), 2, {
      soundResourceName: 'other.ogg',
      volume: 'jump.ogg',
    });

    const externalEvents = project.insertNewExternalEvents('Common', 0);
    externalEvents.setAssociatedLayout('Level1');
    addPlaySoundEvent(project, externalEvents.getEvents(), 0, {
      soundResourceName: 'jump.ogg',
      volume: '100',
    });

    const extension = project.insertNewEventsFunctionsExtension('MyExt', 0);
    const freeFunction = extension
      .getEventsFunctions()
      .insertNewEventsFunction('PlayJump', 0);
    addPlaySoundEvent(project, freeFunction.getEvents(), 0, {
      soundResourceName: 'jump.ogg',
      volume: '100',
    });
    const behaviorFunction = extension
      .getEventsBasedBehaviors()
      .insertNew('Jumper', 0)
      .getEventsFunctions()
      .insertNewEventsFunction('DoJump', 0);
    addPlaySoundEvent(project, behaviorFunction.getEvents(), 0, {
      soundResourceName: 'jump.ogg',
      volume: '100',
    });
    const objectFunction = extension
      .getEventsBasedObjects()
      .insertNew('Button', 0)
      .getEventsFunctions()
      .insertNewEventsFunction('OnClick', 0);
    addPlaySoundEvent(project, objectFunction.getEvents(), 0, {
      soundResourceName: 'jump.ogg',
      volume: '100',
    });

    const { eventsUsages } = findResourceUsages(project, 'jump.ogg');
    expect(eventsUsages).toEqual([
      {
        locationType: 'layout',
        name: 'Level1',
        eventPaths: [[1], [1, 0]],
      },
      {
        locationType: 'external-events',
        name: 'Common',
        eventPaths: [[0]],
      },
      {
        locationType: 'extension',
        name: 'MyExt',
        extensionName: 'MyExt',
        functionName: 'PlayJump',
        behaviorName: undefined,
        objectName: undefined,
        eventPaths: [[0]],
      },
      {
        locationType: 'extension',
        name: 'MyExt',
        extensionName: 'MyExt',
        functionName: 'DoJump',
        behaviorName: 'Jumper',
        objectName: undefined,
        eventPaths: [[0]],
      },
      {
        locationType: 'extension',
        name: 'MyExt',
        extensionName: 'MyExt',
        functionName: 'OnClick',
        behaviorName: undefined,
        objectName: 'Button',
        eventPaths: [[0]],
      },
    ]);

    project.delete();
  });

  it('finds layer effects of scenes and custom objects, project icons, the loading screen and extension source files', () => {
    declareEffectWithResource();
    const project = gd.ProjectHelper.createNewGDJSProject();
    addImageResource(project, 'texture.png');
    const scriptResource = new gd.JavaScriptResource();
    scriptResource.setName('script.js');
    scriptResource.setFile('script.js');
    project.getResourcesManager().addResource(scriptResource);
    scriptResource.delete();

    const scene = project.insertNewLayout('Level1', 0);
    scene.insertNewLayer('Background', 0);
    const effect = scene
      .getLayer('Background')
      .getEffects()
      .insertNewEffect('Waves', 0);
    effect.setEffectType('ResourceUsagesTestEffects::EffectWithTexture');
    effect.setStringParameter('texture', 'texture.png');
    project
      .getPlatformSpecificAssets()
      .set('desktop', 'icon-512', 'texture.png');
    project.getLoadingScreen().setBackgroundImageResourceName('texture.png');
    const extension = project.insertNewEventsFunctionsExtension('MyExt', 0);
    extension.setFullName('My Extension');
    extension.addSourceFile().setResourceName('script.js');
    const customObject = extension
      .getEventsBasedObjects()
      .insertNew('Button', 0);
    customObject.setFullName('Fancy Button');
    const variantEffect = customObject
      .getVariants()
      .insertNewVariant('Dark', 0)
      .getLayers()
      .getLayer('')
      .getEffects()
      .insertNewEffect('Glow', 0);
    variantEffect.setEffectType('ResourceUsagesTestEffects::EffectWithTexture');
    variantEffect.setStringParameter('texture', 'texture.png');

    expect(findResourceUsages(project, 'texture.png').otherUsages).toEqual([
      { kind: 'platform-specific-assets' },
      {
        kind: 'layer-effect',
        sceneName: 'Level1',
        layerName: 'Background',
        effectName: 'Waves',
      },
      {
        kind: 'custom-object-layer-effect',
        extensionName: 'MyExt',
        extensionFullName: 'My Extension',
        eventsBasedObjectName: 'Button',
        eventsBasedObjectFullName: 'Fancy Button',
        variantName: 'Dark',
        layerName: '',
        effectName: 'Glow',
      },
      { kind: 'loading-screen' },
    ]);
    expect(findResourceUsages(project, 'script.js').otherUsages).toEqual([
      {
        kind: 'extension-source-file',
        extensionName: 'MyExt',
        extensionFullName: 'My Extension',
      },
    ]);

    project.delete();
  });
});
