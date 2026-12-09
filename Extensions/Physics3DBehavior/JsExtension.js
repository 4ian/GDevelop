//@ts-check
/// <reference path="../JsExtensionTypes.d.ts" />
/**
 * This is a declaration of an extension for GDevelop 5.
 *
 * ℹ️ Changes in this file are watched and automatically imported if the editor
 * is running. You can also manually run `node import-GDJS-Runtime.js` (in newIDE/app/scripts).
 *
 * The file must be named "JsExtension.js", otherwise GDevelop won't load it.
 * ⚠️ If you make a change and the extension is not loaded, open the developer console
 * and search for any errors.
 *
 * More information on https://github.com/4ian/GDevelop/blob/master/newIDE/README-extensions.md
 */

/** @type {ExtensionModule} */
module.exports = {
  createExtension: function (_, gd) {
    const extension = new gd.PlatformExtension();
    extension
      .setExtensionInformation(
        'Physics3D',
        _('3D physics engine'),
        "The 3D physics engine simulates realistic object physics, with gravity, forces, collisions, joints, etc. It's perfect for almost all 3D games.\n" +
          '\n' +
          'Objects like floors or wall objects should usually be set to "Static" as type. Objects that should be moveable are usually "Dynamic" (default). "Kinematic" objects (typically, players or controlled characters) are only moved by their "linear velocity" and "angular velocity" - they can interact with other objects but only these other objects will move.\n' +
          '\n' +
          'Forces (and impulses) are expressed in all conditions/expressions/actions of the 3D physics engine in Newtons (N). Typical values for a force are 10-200 N. One meter is 100 pixels by default in the game (check the world scale). Mass is expressed in kilograms (kg).',
        'Florian Rival',
        'MIT'
      )
      .setShortDescription(
        '3D rigid-body physics behavior: gravity, forces, collisions, joints. Static/dynamic/kinematic bodies. Mass, damping.'
      )
      .setDimension('3D')
      .setExtensionHelpPath('/behaviors/physics3d')
      .setCategory('Movement')
      .setTags('physics, gravity, obstacle, collision');
    extension
      .addInstructionOrExpressionGroupMetadata(_('3D physics engine'))
      .setIcon('JsPlatform/Extensions/physics3d.svg');
    {
      const behavior = new gd.BehaviorJsImplementation();
      behavior.updateProperty = function (
        behaviorContent,
        propertyName,
        newValue
      ) {
        if (propertyName === 'object3D') {
          behaviorContent.getOrCreateChild('object3D').setStringValue(newValue);
          return true;
        }

        if (propertyName === 'bodyType') {
          const normalizedValue = newValue.toLowerCase();
          let bodyTypeValue = '';
          if (normalizedValue === 'static') bodyTypeValue = 'Static';
          else if (normalizedValue === 'dynamic') bodyTypeValue = 'Dynamic';
          else if (normalizedValue === 'kinematic') bodyTypeValue = 'Kinematic';
          else return false;

          behaviorContent
            .getOrCreateChild('bodyType')
            .setStringValue(bodyTypeValue);
          if (
            bodyTypeValue !== 'Static' &&
            behaviorContent.getChild('shape').getStringValue().toLowerCase() ===
              'mesh'
          ) {
            behaviorContent.getOrCreateChild('shape').setStringValue('Box');
          }
          return true;
        }

        if (propertyName === 'bullet') {
          behaviorContent
            .getOrCreateChild('bullet')
            .setBoolValue(newValue === '1');
          return true;
        }

        if (propertyName === 'fixedRotation') {
          behaviorContent
            .getOrCreateChild('fixedRotation')
            .setBoolValue(newValue === '1');
          return true;
        }

        if (propertyName === 'shape') {
          const normalizedValue = newValue.toLowerCase();
          let shapeValue = '';
          if (normalizedValue === 'box') shapeValue = 'Box';
          else if (normalizedValue === 'capsule') shapeValue = 'Capsule';
          else if (normalizedValue === 'sphere') shapeValue = 'Sphere';
          else if (normalizedValue === 'cylinder') shapeValue = 'Cylinder';
          else if (normalizedValue === 'mesh') shapeValue = 'Mesh';
          else return false;

          behaviorContent.getOrCreateChild('shape').setStringValue(shapeValue);
          if (shapeValue === 'Mesh') {
            behaviorContent
              .getOrCreateChild('bodyType')
              .setStringValue('Static');
          }
          return true;
        }

        if (propertyName === 'meshShapeResourceName') {
          behaviorContent
            .getOrCreateChild('meshShapeResourceName')
            .setStringValue(newValue);
          return true;
        }

        if (propertyName === 'shapeOrientation') {
          const normalizedValue = newValue.toLowerCase();
          let orientationValue = '';
          if (normalizedValue === 'x') orientationValue = 'X';
          else if (normalizedValue === 'y') orientationValue = 'Y';
          else if (normalizedValue === 'z') orientationValue = 'Z';
          else return false;

          behaviorContent
            .getOrCreateChild('shapeOrientation')
            .setStringValue(orientationValue);
          return true;
        }

        if (propertyName === 'shapeDimensionA') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('shapeDimensionA')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'shapeDimensionB') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('shapeDimensionB')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'shapeDimensionC') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('shapeDimensionC')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'shapeOffsetX') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('shapeOffsetX')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'shapeOffsetY') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('shapeOffsetY')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'shapeOffsetZ') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('shapeOffsetZ')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'massCenterOffsetX') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('massCenterOffsetX')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'massCenterOffsetY') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('massCenterOffsetY')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'massCenterOffsetZ') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('massCenterOffsetZ')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'density') {
          behaviorContent
            .getOrCreateChild('density')
            .setDoubleValue(parseFloat(newValue));
          return true;
        }

        if (propertyName === 'massOverride') {
          behaviorContent
            .getOrCreateChild('massOverride')
            .setDoubleValue(parseFloat(newValue));
          return true;
        }

        if (propertyName === 'friction') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('friction')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'restitution') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('restitution')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'linearDamping') {
          const newValueAsNumber = Math.max(0, parseFloat(newValue));
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('linearDamping')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'angularDamping') {
          const newValueAsNumber = Math.max(0, parseFloat(newValue));
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('angularDamping')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gravityScale') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gravityScale')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        // Both edit the layers of the static and of the moving objects.
        if (
          propertyName === 'layers' ||
          propertyName === 'layersIfDynamicOrKinematic'
        ) {
          behaviorContent
            .getOrCreateChild('layers')
            .setIntValue(parseInt(newValue, 10));
          return true;
        }

        if (propertyName === 'masks') {
          behaviorContent
            .getOrCreateChild('masks')
            .setIntValue(parseInt(newValue, 10));
          return true;
        }

        return false;
      };
      behavior.getProperties = function (behaviorContent) {
        const behaviorProperties = new gd.MapStringPropertyDescriptor();

        // The shape decides which dimensions are meaningful and how they
        // should be labelled, so these properties adapt themselves to it.
        const shape = behaviorContent.getChild('shape').getStringValue();
        const isBoxShape = shape === 'Box';
        const isMeshShape = shape === 'Mesh';

        behaviorProperties
          .getOrCreate('object3D')
          .setValue(behaviorContent.getChild('object3D').getStringValue())
          .setType('Behavior')
          .setLabel(_('3D capability'))
          .addExtraInfo('Scene3D::Base3DBehavior');

        behaviorProperties
          .getOrCreate('bodyType')
          .setValue(behaviorContent.getChild('bodyType').getStringValue())
          .setType('Choice')
          .setLabel(_('Type'))
          .addChoice('Static', _('Static'))
          .addChoice('Dynamic', _('Dynamic'))
          .addChoice('Kinematic', _('Kinematic'))
          .setDescription(
            _(
              'Static objects never move (obstacles). Dynamic objects are moved by gravity, forces and collisions. Kinematic objects only move by their velocity or other behaviors, and push dynamic objects.'
            )
          )
          .setHasImpactOnOtherProperties(true);
        behaviorProperties
          .getOrCreate('bullet')
          .setValue(
            behaviorContent.getChild('bullet').getBoolValue() ? 'true' : 'false'
          )
          .setType('Boolean')
          .setLabel(_('Considered as a bullet'))
          .setDescription(
            _(
              'Uses a more accurate collision detection, to stop fast objects from passing through others. Slower, so enable it only when needed.'
            )
          )
          .setGroup(_('Physics body advanced settings'))
          .setAdvanced(true);
        behaviorProperties
          .getOrCreate('fixedRotation')
          .setValue(
            behaviorContent.getChild('fixedRotation').getBoolValue()
              ? 'true'
              : 'false'
          )
          .setType('Boolean')
          .setLabel(_('Fixed rotation'))
          .setDescription(
            _(
              "If enabled, the object won't rotate and will stay at the same angle."
            )
          )
          .setGroup(_('Movement'));
        behaviorProperties
          .getOrCreate('shape')
          .setValue(behaviorContent.getChild('shape').getStringValue())
          .setType('Choice')
          .setLabel(_('Shape'))
          .setDescription(
            _(
              'The shape used for collisions. It gives their meaning to the dimension properties. Objects giving their own surface, like terrains, always use it and are static.'
            )
          )
          .addChoice('Box', _('Box'))
          .addChoice('Capsule', _('Capsule'))
          .addChoice('Sphere', _('Sphere'))
          .addChoice('Cylinder', _('Cylinder'))
          .addChoice('Mesh', _('Mesh (works for Static only)'))
          .setHasImpactOnOtherProperties(true);
        behaviorProperties
          .getOrCreate('meshShapeResourceName')
          .setValue(
            behaviorContent.getChild('meshShapeResourceName').getStringValue()
          )
          .setType('resource')
          .addExtraInfo('model3D')
          .setLabel(_('Simplified 3D model'))
          .setDescription(_("Leave empty to use object's one"))
          // Only used by the "Mesh" shape.
          .setHidden(!isMeshShape)
          .setHasImpactOnOtherProperties(true);
        behaviorProperties
          .getOrCreate('shapeOrientation')
          .setValue(
            behaviorContent.getChild('shapeOrientation').getStringValue()
          )
          .setType('Choice')
          .setLabel(_('Shape orientation'))
          .setDescription(
            _('Axis along which the capsule or cylinder is extended.')
          )
          .addChoice('Z', _('Z'))
          .addChoice('Y', _('Y'))
          .addChoice('X', _('X'))
          // Only capsules and cylinders can be oriented.
          .setHidden(shape !== 'Capsule' && shape !== 'Cylinder');
        behaviorProperties
          .getOrCreate('shapeDimensionA')
          .setValue(
            behaviorContent
              .getChild('shapeDimensionA')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(isBoxShape ? _('Width') : _('Radius'))
          .setDescription(
            _(
              'Width of the box, or radius of the sphere, capsule or cylinder. Use 0 to follow the object size.'
            )
          )
          // The "Mesh" shape uses a 3D model instead of dimensions.
          .setHidden(isMeshShape);
        behaviorProperties
          .getOrCreate('shapeDimensionB')
          .setValue(
            behaviorContent
              .getChild('shapeDimensionB')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(isBoxShape ? _('Height') : _('Depth'))
          .setDescription(
            _(
              'Height of the box, or size of the capsule or cylinder along its orientation axis. Not used by a sphere. Use 0 to follow the object size.'
            )
          )
          // A sphere only needs a radius and a mesh uses a 3D model.
          .setHidden(isMeshShape || shape === 'Sphere');
        behaviorProperties
          .getOrCreate('shapeDimensionC')
          .setValue(
            behaviorContent
              .getChild('shapeDimensionC')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Depth'))
          .setDescription(
            _(
              'Depth of the box. Only used by a box. Use 0 to follow the object depth.'
            )
          )
          // Only a box has a third dimension to configure.
          .setHidden(!isBoxShape);
        if (!behaviorContent.hasChild('shapeOffsetX')) {
          behaviorContent.addChild('shapeOffsetX').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('shapeOffsetX')
          .setValue(
            behaviorContent
              .getChild('shapeOffsetX')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Shape offset X'))
          .setDescription(
            _(
              'Offset of the collision shape relative to the object center, on the X axis.'
            )
          )
          .setAdvanced(true);
        if (!behaviorContent.hasChild('shapeOffsetY')) {
          behaviorContent.addChild('shapeOffsetY').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('shapeOffsetY')
          .setValue(
            behaviorContent
              .getChild('shapeOffsetY')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Shape offset Y'))
          .setDescription(
            _(
              'Offset of the collision shape relative to the object center, on the Y axis.'
            )
          )
          .setAdvanced(true);
        if (!behaviorContent.hasChild('shapeOffsetZ')) {
          behaviorContent.addChild('shapeOffsetZ').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('shapeOffsetZ')
          .setValue(
            behaviorContent
              .getChild('shapeOffsetZ')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Shape offset Z'))
          .setDescription(
            _(
              'Offset of the collision shape relative to the object center, on the Z axis.'
            )
          )
          .setAdvanced(true);
        if (!behaviorContent.hasChild('massCenterOffsetX')) {
          behaviorContent.addChild('massCenterOffsetX').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('massCenterOffsetX')
          .setValue(
            behaviorContent
              .getChild('massCenterOffsetX')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Center of mass X'))
          .setDescription(
            _(
              'Offset of the center of mass relative to the object center, on the X axis.'
            )
          )
          .setAdvanced(true);
        if (!behaviorContent.hasChild('massCenterOffsetY')) {
          behaviorContent.addChild('massCenterOffsetY').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('massCenterOffsetY')
          .setValue(
            behaviorContent
              .getChild('massCenterOffsetY')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Center of mass Y'))
          .setDescription(
            _(
              'Offset of the center of mass relative to the object center, on the Y axis.'
            )
          )
          .setAdvanced(true);
        if (!behaviorContent.hasChild('massCenterOffsetZ')) {
          behaviorContent.addChild('massCenterOffsetZ').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('massCenterOffsetZ')
          .setValue(
            behaviorContent
              .getChild('massCenterOffsetZ')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setLabel(_('Center of mass Z'))
          .setDescription(
            _(
              'Offset of the center of mass relative to the object center, on the Z axis.'
            )
          )
          .setAdvanced(true);
        behaviorProperties
          .getOrCreate('density')
          .setValue(
            behaviorContent.getChild('density').getDoubleValue().toString(10)
          )
          .setType('Number')
          .setLabel(_('Density'))
          .setDescription(
            _(
              'Define the weight of the object, according to its size. The bigger the density, the heavier the object.'
            )
          );
        if (!behaviorContent.hasChild('massOverride')) {
          behaviorContent.addChild('massOverride').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('massOverride')
          .setLabel(_('Mass override'))
          .setGroup('')
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('massOverride')
              .getDoubleValue()
              .toString(10)
          )
          .setDescription(
            _(
              'Mass of the object, replacing the one computed from its density and size. Use 0 to use the density.'
            )
          );
        behaviorProperties
          .getOrCreate('friction')
          .setValue(
            behaviorContent.getChild('friction').getDoubleValue().toString(10)
          )
          .setType('Number')
          .setLabel(_('Friction'))
          .setDescription(
            _(
              'The friction applied when touching other objects. The higher the value, the more friction.'
            )
          )
          .setGroup(_('Movement'));
        behaviorProperties
          .getOrCreate('restitution')
          .setValue(
            behaviorContent
              .getChild('restitution')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setLabel(_('Restitution'))
          .setDescription(
            _(
              'The "bounciness" of the object. The higher the value, the more other objects will bounce against it.'
            )
          )
          .setGroup(_('Movement'));
        behaviorProperties
          .getOrCreate('linearDamping')
          .setValue(
            behaviorContent
              .getChild('linearDamping')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setLabel(_('Linear damping'))
          .setDescription(
            _(
              'Slows down the movement of the object over time, like air resistance. Use 0 for no slowdown.'
            )
          )
          .setGroup(_('Movement'));

        behaviorProperties
          .getOrCreate('angularDamping')
          .setValue(
            behaviorContent
              .getChild('angularDamping')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setLabel(_('Angular damping'))
          .setDescription(
            _(
              'Slows down the rotation of the object over time, so that its spins fade out. Use 0 for no slowdown.'
            )
          )
          .setGroup(_('Movement'));
        behaviorProperties
          .getOrCreate('gravityScale')
          .setValue(
            behaviorContent
              .getChild('gravityScale')
              .getDoubleValue()
              .toString(10)
          )
          .setType('Number')
          .setLabel(_('Gravity scale'))
          .setDescription(
            _(
              'Multiplies the gravity applied to this object. Use 0 to ignore gravity, 1 for normal gravity.'
            )
          )

          .setGroup(_('Gravity'))
          .setAdvanced(true);
        // Static objects use the layers 1 to 4 and moving ones the layers 5 to
        // 8, so that they never register in the wrong layer group. Both are
        // shown, as the type can be changed during the game.
        const staticCollisionFilteringGroup =
          _('Collision filtering') + ' > ' + _('If static');
        const movingCollisionFilteringGroup =
          _('Collision filtering') + ' > ' + _('If dynamic or kinematic');
        const layersValue = behaviorContent
          .getChild('layers')
          .getIntValue()
          .toString(10);
        behaviorProperties
          .getOrCreate('layers')
          .setValue(layersValue)
          .setType('Bitmask')
          .addExtraInfo('bitCount=4')
          .addExtraInfo('firstBit=0')
          .setLabel(_('Layers'))
          .setDescription(
            _(
              'Layers the object belongs to while it is static: the layers 1 to 4. A static object collides with the dynamic and kinematic objects whose masks include its layers.'
            )
          )
          .setGroup(staticCollisionFilteringGroup)
          .setAdvanced(true);
        behaviorProperties
          .getOrCreate('layersIfDynamicOrKinematic')
          .setValue(layersValue)
          .setType('Bitmask')
          .addExtraInfo('bitCount=4')
          .addExtraInfo('firstBit=4')
          .setLabel(_('Layers'))
          .setDescription(
            _(
              'Layers the object belongs to while it is dynamic or kinematic: the layers 5 to 8.'
            )
          )
          .setGroup(movingCollisionFilteringGroup)
          .setAdvanced(true);
        behaviorProperties
          .getOrCreate('masks')
          .setValue(
            behaviorContent.getChild('masks').getIntValue().toString(10)
          )
          .setType('Bitmask')
          .addExtraInfo('bitCount=8')
          .setLabel(_('Masks (collides with)'))
          .setDescription(
            _(
              'Layers the object collides with while it is dynamic or kinematic: layers 1 to 4 of static objects, layers 5 to 8 of dynamic and kinematic objects. Not used while static.'
            )
          )
          .setGroup(movingCollisionFilteringGroup)
          .setAdvanced(true);

        return behaviorProperties;
      };

      behavior.initializeContent = function (behaviorContent) {
        behaviorContent.addChild('object3D').setStringValue('');
        behaviorContent.addChild('bodyType').setStringValue('Dynamic');
        behaviorContent.addChild('bullet').setBoolValue(false);
        behaviorContent.addChild('fixedRotation').setBoolValue(false);
        behaviorContent.addChild('shape').setStringValue('Box');
        behaviorContent.addChild('meshShapeResourceName').setStringValue('');
        behaviorContent.addChild('shapeOrientation').setStringValue('Z');
        behaviorContent.addChild('shapeDimensionA').setDoubleValue(0);
        behaviorContent.addChild('shapeDimensionB').setDoubleValue(0);
        behaviorContent.addChild('shapeDimensionC').setDoubleValue(0);
        behaviorContent.addChild('shapeOffsetX').setDoubleValue(0);
        behaviorContent.addChild('shapeOffsetY').setDoubleValue(0);
        behaviorContent.addChild('shapeOffsetZ').setDoubleValue(0);
        behaviorContent.addChild('massCenterOffsetX').setDoubleValue(0);
        behaviorContent.addChild('massCenterOffsetY').setDoubleValue(0);
        behaviorContent.addChild('massCenterOffsetZ').setDoubleValue(0);
        behaviorContent.addChild('massOverride').setDoubleValue(0);
        behaviorContent.addChild('density').setDoubleValue(1.0);
        behaviorContent.addChild('friction').setDoubleValue(0.3);
        behaviorContent.addChild('restitution').setDoubleValue(0.1);
        behaviorContent.addChild('linearDamping').setDoubleValue(0.1);
        behaviorContent.addChild('angularDamping').setDoubleValue(0.1);
        behaviorContent.addChild('gravityScale').setDoubleValue(1);
        behaviorContent.addChild('layers').setIntValue((1 << 4) | (1 << 0));
        behaviorContent.addChild('masks').setIntValue((1 << 4) | (1 << 0));
      };

      const sharedData = new gd.BehaviorSharedDataJsImplementation();
      sharedData.updateProperty = function (
        sharedContent,
        propertyName,
        newValue
      ) {
        if (propertyName === 'gravityX') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          sharedContent.getChild('gravityX').setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gravityY') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          sharedContent.getChild('gravityY').setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gravityZ') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          sharedContent.getChild('gravityZ').setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'worldScale') {
          const newValueAsNumber = parseInt(newValue, 10);
          if (newValueAsNumber !== newValueAsNumber) return false;
          if (!sharedContent.hasChild('worldScale')) {
            sharedContent.addChild('worldScale');
          }
          sharedContent.getChild('worldScale').setDoubleValue(newValueAsNumber);
          return true;
        }
        return false;
      };
      sharedData.getProperties = function (sharedContent) {
        const sharedProperties = new gd.MapStringPropertyDescriptor();

        sharedProperties
          .getOrCreate('gravityX')
          .setValue(
            sharedContent.getChild('gravityX').getDoubleValue().toString(10)
          )
          .setType('Number')
          .setLabel(_('Gravity on X axis'))
          .setDescription(
            _(
              'Gravity along the X axis applied to all 3D physics objects of the scene, in m/s².'
            )
          )
          .setAdvanced(true);
        sharedProperties
          .getOrCreate('gravityY')
          .setValue(
            sharedContent.getChild('gravityY').getDoubleValue().toString(10)
          )
          .setType('Number')
          .setLabel(_('Gravity on Y axis'))
          .setDescription(
            _(
              'Gravity along the Y axis applied to all 3D physics objects of the scene, in m/s².'
            )
          )
          .setAdvanced(true);
        sharedProperties
          .getOrCreate('gravityZ')
          .setValue(
            sharedContent.getChild('gravityZ').getDoubleValue().toString(10)
          )
          .setType('Number')
          .setLabel(_('Gravity on Z axis'))
          .setDescription(
            _(
              'Gravity along the Z axis applied to all 3D physics objects of the scene, in m/s². Negative values pull downwards: -9.8 is the gravity on Earth.'
            )
          )
          .setAdvanced(true);

        sharedProperties
          .getOrCreate('worldScale')
          .setValue(
            sharedContent.getChild('worldScale').getDoubleValue().toString(10)
          )
          .setType('Number')
          .setLabel(_('World scale'))
          .setDescription(
            _(
              'Number of pixels for 1 meter in the physics world. Sizes, positions and speeds of all 3D physics objects are converted with it.'
            )
          )
          .setAdvanced(true);

        return sharedProperties;
      };
      sharedData.initializeContent = function (behaviorContent) {
        behaviorContent.addChild('gravityX').setDoubleValue(0);
        behaviorContent.addChild('gravityY').setDoubleValue(0);
        behaviorContent.addChild('gravityZ').setDoubleValue(-9.8);
        behaviorContent.addChild('worldScale').setDoubleValue(100);
      };

      const aut = extension
        .addBehavior(
          'Physics3DBehavior',
          _('3D physics engine'),
          'Physics3D',
          _(
            'Simulate realistic 3D physics for this object including gravity, forces, collisions, etc.'
          ),
          '',
          'JsPlatform/Extensions/physics3d.svg',
          'Physics3DBehavior',
          //@ts-ignore The class hierarchy is incorrect leading to a type error, but this is valid.
          behavior,
          sharedData
        )
        .markAsIrrelevantForChildObjects()
        .addIncludeFile(
          'Extensions/Physics3DBehavior/Physics3DRuntimeBehavior.js'
        )
        .addRequiredFile('Extensions/Physics3DBehavior/jolt-physics.wasm.js')
        .addRequiredFile('Extensions/Physics3DBehavior/jolt-physics.wasm.wasm')
        .setOpenFullEditorLabel(_('Edit shape and advanced settings'));

      // Global
      aut
        .addExpression(
          'WorldScale',
          _('World scale'),
          _('Return the world scale.'),
          _('Global'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getWorldScale');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'GravityX',
          _('World gravity on X axis'),
          _('the world gravity on X axis') +
            ' ' +
            _(
              'While an object is needed, this will apply to all objects using the behavior.'
            ),
          _('the world gravity on X axis'),
          _('Global'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Gravity (in Newton)')
          )
        )
        .setFunctionName('setGravityX')
        .setGetter('getGravityX');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'GravityY',
          _('World gravity on Y axis'),
          _('the world gravity on Y axis') +
            ' ' +
            _(
              'While an object is needed, this will apply to all objects using the behavior.'
            ),
          _('the world gravity on Y axis'),
          _('Global'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Gravity (in Newton)')
          )
        )
        .setFunctionName('setGravityY')
        .setGetter('getGravityY');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'GravityZ',
          _('World gravity on Z axis'),
          _('the world gravity on Z axis') +
            ' ' +
            _(
              'While an object is needed, this will apply to all objects using the behavior.'
            ),
          _('the world gravity on Z axis'),
          _('Global'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Gravity (in Newton)')
          )
        )
        .setFunctionName('setGravityZ')
        .setGetter('getGravityZ');

      aut
        .addScopedCondition(
          'IsDynamic',
          _('Is dynamic'),
          _('Check if an object is dynamic.'),
          _('_PARAM0_ is dynamic'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('isDynamic');

      aut
        .addScopedCondition(
          'IsStatic',
          _('Is static'),
          _('Check if an object is static.'),
          _('_PARAM0_ is static'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('isStatic');

      aut
        .addScopedCondition(
          'IsKinematic',
          _('Is kinematic'),
          _('Check if an object is kinematic.'),
          _('_PARAM0_ is kinematic'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('isKinematic');

      aut
        .addScopedAction(
          'SetBodyType',
          _('Body type'),
          _(
            'Change the type of the body: static, dynamic or kinematic. For instance, an enemy moved by a pathfinding behavior can be kinematic, and become dynamic to be thrown by an impulse when it is hit. The velocities are kept. Static bodies are in the layers 1 to 4, dynamic and kinematic bodies in the layers 5 to 8: with the default layers (1 and 5), the object collides with the same objects after the change. Nothing is changed while a 3D character or 3D car behavior of the object is activated (it gets back its type from the editor when activated again), and for mesh shapes (only static).'
          ),
          _('Change the body type of _PARAM0_ to _PARAM2_'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter(
          'stringWithSelector',
          _('Body type'),
          '["Static", "Dynamic", "Kinematic"]',
          false
        )
        .getCodeExtraInformation()
        .setFunctionName('setBodyType');

      aut
        .addScopedCondition(
          'IsBullet',
          _('Is treated as a bullet'),
          _('Check if the object is being treated as a bullet.'),
          _('_PARAM0_ is treated as a bullet'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('isBullet');

      aut
        .addScopedAction(
          'SetBullet',
          _('Treat as bullet'),
          _(
            'Treat the object as a bullet. Better collision handling on high speeds at cost of some performance.'
          ),
          _('Treat _PARAM0_ as bullet: _PARAM2_'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('yesorno', _('Treat as bullet'), '', false)
        .setDefaultValue('false')
        .getCodeExtraInformation()
        .setFunctionName('setBullet');

      aut
        .addScopedCondition(
          'HasFixedRotation',
          _('Has fixed rotation'),
          _('Check if an object has fixed rotation.'),
          _('_PARAM0_ has fixed rotation'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('hasFixedRotation');

      aut
        .addScopedAction(
          'SetFixedRotation',
          _('Fixed rotation'),
          _(
            "Enable or disable an object fixed rotation. If enabled the object won't be able to rotate. This action has no effect on characters."
          ),
          _('Set _PARAM0_ fixed rotation: _PARAM2_'),
          _('Dynamics'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('yesorno', _('Fixed rotation'), '', false)
        .setDefaultValue('false')
        .getCodeExtraInformation()
        .setFunctionName('setFixedRotation');

      // Body settings
      aut
        .addScopedAction(
          'ShapeScale',
          _('Shape scale'),
          _(
            'Modify an object shape scale. It affects custom shape dimensions. If custom dimensions are not set, the body will be scaled automatically to the object size.'
          ),
          _('the shape scale'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .getCodeExtraInformation()
        .setFunctionName('setShapeScale')
        .setGetter('getShapeScale');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'Density',
          _('Density'),
          _(
            "the object density. The body's density and volume determine its mass."
          ),
          _('the density'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setDensity')
        .setGetter('getDensity');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'ShapeOffsetX',
          _('Shape offset X'),
          _('the object shape offset on X.'),
          _('the shape offset on X'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setShapeOffsetX')
        .setGetter('getShapeOffsetX');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'ShapeOffsetY',
          _('Shape offset Y'),
          _('the object shape offset on Y.'),
          _('the shape offset on Y'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setShapeOffsetY')
        .setGetter('getShapeOffsetY');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'ShapeOffsetZ',
          _('Shape offset Z'),
          _('the object shape offset on Z.'),
          _('the shape offset on Z'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setShapeOffsetZ')
        .setGetter('getShapeOffsetZ');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'Friction',
          _('Friction'),
          _(
            "the object friction. How much energy is lost from the movement of one object over another. The combined friction from two bodies is calculated as 'sqrt(bodyA.friction * bodyB.friction)'."
          ),
          _('the friction'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setFriction')
        .setGetter('getFriction');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'Restitution',
          _('Restitution'),
          _(
            "the object restitution. Energy conservation on collision. The combined restitution from two bodies is calculated as 'max(bodyA.restitution, bodyB.restitution)'."
          ),
          _('the restitution'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setRestitution')
        .setGetter('getRestitution');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'LinearDamping',
          _('Linear damping'),
          _(
            'the object linear damping. How much movement speed is lost across the time.'
          ),
          _('the linear damping'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setLinearDamping')
        .setGetter('getLinearDamping');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'AngularDamping',
          _('Angular damping'),
          _(
            'the object angular damping. How much angular speed is lost across the time.'
          ),
          _('the angular damping'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters('number', gd.ParameterOptions.makeNewOptions())
        .setFunctionName('setAngularDamping')
        .setGetter('getAngularDamping');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'GravityScale',
          _('Gravity scale'),
          _(
            'the object gravity scale. The gravity applied to an object is the world gravity multiplied by the object gravity scale.'
          ),
          _('the gravity scale'),
          _('Body settings'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Scale (1 by default)')
          )
        )
        .setFunctionName('setGravityScale')
        .setGetter('getGravityScale');

      // Filtering
      aut
        .addScopedCondition(
          'LayerEnabled',
          _('Layer enabled'),
          _('Check if an object has a specific layer enabled.'),
          _('_PARAM0_ has layer _PARAM2_ enabled'),
          _('Filtering'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Layer (1 - 8)'))
        .getCodeExtraInformation()
        .setFunctionName('layerEnabled');

      aut
        .addScopedAction(
          'EnableLayer',
          _('Enable layer'),
          _(
            'Enable or disable a layer for an object. Two objects collide if any layer of the first object matches any mask of the second one and vice versa.'
          ),
          _('Enable layer _PARAM2_ for _PARAM0_: _PARAM3_'),
          _('Filtering'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Layer (1 - 8)'))
        .addParameter('yesorno', _('Enable'), '', false)
        .setDefaultValue('true')
        .getCodeExtraInformation()
        .setFunctionName('enableLayer');

      aut
        .addScopedCondition(
          'MaskEnabled',
          _('Mask enabled'),
          _('Check if an object has a specific mask enabled.'),
          _('_PARAM0_ has mask _PARAM2_ enabled'),
          _('Filtering'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Mask (1 - 8)'))
        .getCodeExtraInformation()
        .setFunctionName('maskEnabled');

      aut
        .addScopedAction(
          'EnableMask',
          _('Enable mask'),
          _(
            'Enable or disable a mask for an object. Two objects collide if any layer of the first object matches any mask of the second one and vice versa.'
          ),
          _('Enable mask _PARAM2_ for _PARAM0_: _PARAM3_'),
          _('Filtering'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Mask (1 - 8)'))
        .addParameter('yesorno', _('Enable'), '', false)
        .setDefaultValue('true')
        .getCodeExtraInformation()
        .setFunctionName('enableMask');

      // Velocity
      aut
        .addExpressionAndConditionAndAction(
          'number',
          'LinearVelocityX',
          _('Linear velocity X'),
          _('the object linear velocity on X'),
          _('the linear velocity on X'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setLinearVelocityX')
        .setGetter('getLinearVelocityX');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'LinearVelocityY',
          _('Linear velocity Y'),
          _('the object linear velocity on Y'),
          _('the linear velocity on Y'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setLinearVelocityY')
        .setGetter('getLinearVelocityY');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'LinearVelocityZ',
          _('Linear velocity Z'),
          _('the object linear velocity on Z'),
          _('the linear velocity on Z'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setLinearVelocityZ')
        .setGetter('getLinearVelocityZ');

      aut
        .addExpressionAndCondition(
          'number',
          'LinearVelocityLength',
          _('Linear velocity'),
          _('the object linear velocity length'),
          _('the linear velocity length'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed to compare to (in pixels per second)')
          )
        )
        .setFunctionName('getLinearVelocityLength');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'AngularVelocityX',
          _('Angular velocity X'),
          _('the object angular velocity around X'),
          _('the angular velocity around X'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angular speed (in degrees per second)')
          )
        )
        .setFunctionName('setAngularVelocityX')
        .setGetter('getAngularVelocityX');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'AngularVelocityY',
          _('Angular velocity Y'),
          _('the object angular velocity around Y'),
          _('the angular velocity around Y'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angular speed (in degrees per second)')
          )
        )
        .setFunctionName('setAngularVelocityY')
        .setGetter('getAngularVelocityY');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'AngularVelocityZ',
          _('Angular velocity Z'),
          _('the object angular velocity around Z'),
          _('the angular velocity around Z'),
          _('Velocity'),
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angular speed (in degrees per second)')
          )
        )
        .setFunctionName('setAngularVelocityZ')
        .setGetter('getAngularVelocityZ');

      // Forces and impulses
      aut
        .addScopedAction(
          'ApplyForce',
          _('Apply force (at a point)'),
          _(
            'Apply a force to the object over time. It "accelerates" an object and must be used every frame during a time period.'
          ),
          _(
            'Apply a force of _PARAM2_ ; _PARAM3_ ; _PARAM4_ to _PARAM0_ at _PARAM5_ ; _PARAM6_ ; _PARAM7_'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('X component (N)'))
        .addParameter('expression', _('Y component (N)'))
        .addParameter('expression', _('Z component (N)'))
        .setParameterLongDescription(
          _('A force is like an acceleration but depends on the mass.')
        )
        .addParameter('expression', _('Application point on X axis'))
        .addParameter('expression', _('Application point on Y axis'))
        .addParameter('expression', _('Application point on Z axis'))
        .setParameterLongDescription(
          _(
            'Use `MassCenterX`, `MassCenterY` and `MassCenterZ` expressions to avoid any rotation.'
          )
        )
        .getCodeExtraInformation()
        .setFunctionName('applyForce');

      aut
        .addScopedAction(
          'ApplyForceAtCenter',
          _('Apply force (at center)'),
          _(
            'Apply a force to the object over time. It "accelerates" an object and must be used every frame during a time period.'
          ),
          _(
            'Apply a force of _PARAM2_ ; _PARAM3_ ; _PARAM4_ at the center of _PARAM0_'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('X component (N)'))
        .addParameter('expression', _('Y component (N)'))
        .addParameter('expression', _('Z component (N)'))
        .setParameterLongDescription(
          _('A force is like an acceleration but depends on the mass.')
        )
        .getCodeExtraInformation()
        .setFunctionName('applyForceAtCenter');

      aut
        .addScopedAction(
          'ApplyForceTowardPosition',
          _('Apply force toward position'),
          _(
            'Apply a force to the object over time to move it toward a position. It "accelerates" an object and must be used every frame during a time period.'
          ),
          _(
            'Apply to _PARAM0_ a force of length _PARAM2_ towards _PARAM3_ ; _PARAM4_ ; _PARAM5_'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Length (N)'))
        .setParameterLongDescription(
          _('A force is like an acceleration but depends on the mass.')
        )
        .addParameter('expression', _('X position'))
        .addParameter('expression', _('Y position'))
        .addParameter('expression', _('Z position'))
        .getCodeExtraInformation()
        .setFunctionName('applyForceTowardPosition');

      aut
        .addScopedAction(
          'ApplyImpulse',
          _('Apply impulse (at a point)'),
          _(
            'Apply an impulse to the object. It instantly changes the speed, to give an initial speed for instance.'
          ),
          _(
            'Apply an impulse of _PARAM2_ ; _PARAM3_ ; _PARAM4_ to _PARAM0_ at _PARAM5_ ; _PARAM6_ ; _PARAM7_'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('X component (N·s or kg·m·s⁻¹)'))
        .addParameter('expression', _('Y component (N·s or kg·m·s⁻¹)'))
        .addParameter('expression', _('Z component (N·s or kg·m·s⁻¹)'))
        .setParameterLongDescription(
          _('An impulse is like a speed addition but depends on the mass.')
        )
        .addParameter('expression', _('Application point on X axis'))
        .addParameter('expression', _('Application point on Y axis'))
        .addParameter('expression', _('Application point on Z axis'))
        .setParameterLongDescription(
          _(
            'Use `MassCenterX`, `MassCenterY` and `MassCenterZ` expressions to avoid any rotation.'
          )
        )
        .getCodeExtraInformation()
        .setFunctionName('applyImpulse');

      aut
        .addScopedAction(
          'ApplyImpulseAtCenter',
          _('Apply impulse (at center)'),
          _(
            'Apply an impulse to the object. It instantly changes the speed, to give an initial speed for instance.'
          ),
          _(
            'Apply an impulse of _PARAM2_ ; _PARAM3_ ; _PARAM4_ at the center of _PARAM0_'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('X component (N·s or kg·m·s⁻¹)'))
        .addParameter('expression', _('Y component (N·s or kg·m·s⁻¹)'))
        .addParameter('expression', _('Z component (N·s or kg·m·s⁻¹)'))
        .setParameterLongDescription(
          _('An impulse is like a speed addition but depends on the mass.')
        )
        .getCodeExtraInformation()
        .setFunctionName('applyImpulseAtCenter');

      aut
        .addScopedAction(
          'ApplyImpulseTowardPosition',
          _('Apply impulse toward position'),
          _(
            'Apply an impulse to the object to move it toward a position. It instantly changes the speed, to give an initial speed for instance.'
          ),
          _(
            'Apply to _PARAM0_ an impulse of length _PARAM2_ towards _PARAM3_ ; _PARAM4_ ; _PARAM5_'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Length (N·s or kg·m·s⁻¹)'))
        .setParameterLongDescription(
          _('An impulse is like a speed addition but depends on the mass.')
        )
        .addParameter('expression', _('X position'))
        .addParameter('expression', _('Y position'))
        .addParameter('expression', _('Z position'))
        .getCodeExtraInformation()
        .setFunctionName('applyImpulseTowardPosition');

      aut
        .addScopedAction(
          'ApplyTorque',
          _('Apply torque (rotational force)'),
          _(
            'Apply a torque (also called "rotational force") to the object. It "accelerates" an object rotation and must be used every frame during a time period.'
          ),
          _('Apply a torque of _PARAM2_ ; _PARAM3_ ; _PARAM4_ to _PARAM0_ an'),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Torque around X (N·m)'))
        .addParameter('expression', _('Torque around Y (N·m)'))
        .addParameter('expression', _('Torque around Z (N·m)'))
        .setParameterLongDescription(
          _('A torque is like a rotation acceleration but depends on the mass.')
        )
        .getCodeExtraInformation()
        .setFunctionName('applyTorque');

      aut
        .addScopedAction(
          'ApplyAngularImpulse',
          _('Apply angular impulse (rotational impulse)'),
          _(
            'Apply an angular impulse (also called a "rotational impulse") to the object. It instantly changes the rotation speed, to give an initial speed for instance.'
          ),
          _(
            'Apply angular impulse of _PARAM2_ ; _PARAM3_ ; _PARAM4_ to _PARAM0_ an'
          ),
          _('Forces & impulses'),
          'JsPlatform/Extensions/physics3d.svg',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .addParameter('expression', _('Angular impulse around X (N·m·s)'))
        .addParameter('expression', _('Angular impulse around Y (N·m·s)'))
        .addParameter('expression', _('Angular impulse around Z (N·m·s)'))
        .setParameterLongDescription(
          _(
            'An impulse is like a rotation speed addition but depends on the mass.'
          )
        )
        .getCodeExtraInformation()
        .setFunctionName('applyAngularImpulse');

      aut
        .addExpression(
          'Mass',
          _('Mass'),
          _('Return the mass of the object (in kilograms)'),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getMass');

      aut
        .addExpression(
          'InertiaAroundX',
          _('Inertia around X'),
          _(
            'Return the inertia around X axis of the object (in kilograms · meters²) when for its default rotation is (0°; 0°; 0°)'
          ),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getInertiaAroundX');

      aut
        .addExpression(
          'InertiaAroundY',
          _('Inertia around Y'),
          _(
            'Return the inertia around Y axis of the object (in kilograms · meters²) when for its default rotation is (0°; 0°; 0°)'
          ),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getInertiaAroundY');

      aut
        .addExpression(
          'InertiaAroundZ',
          _('Inertia around Z'),
          _(
            'Return the inertia around Z axis of the object (in kilograms · meters²) when for its default rotation is (0°; 0°; 0°)'
          ),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getInertiaAroundZ');

      aut
        .addExpression(
          'MassCenterX',
          _('Mass center X'),
          _('Mass center X'),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getMassCenterX');

      aut
        .addExpression(
          'MassCenterY',
          _('Mass center Y'),
          _('Mass center Y'),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getMassCenterY');

      aut
        .addExpression(
          'MassCenterZ',
          _('Mass center Z'),
          _('Mass center Z'),
          '',
          'JsPlatform/Extensions/physics3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
        .getCodeExtraInformation()
        .setFunctionName('getMassCenterZ');
    }
    // Collision
    extension
      .addCondition(
        'Collision',
        _('Collision'),
        _('Check if two objects collide.'),
        _('_PARAM0_ is colliding with _PARAM2_'),
        '',
        'JsPlatform/Extensions/physics3d.svg',
        'JsPlatform/Extensions/physics3d.svg'
      )
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addCodeOnlyParameter('conditionInverted', '')
      .getCodeExtraInformation()
      .addIncludeFile('Extensions/Physics3DBehavior/Physics3DTools.js')
      .addIncludeFile(
        'Extensions/Physics3DBehavior/Physics3DRuntimeBehavior.js'
      )
      .setFunctionName('gdjs.physics3d.areObjectsColliding');

    extension
      .addCondition(
        'CollisionStarted',
        _('Collision started'),
        _('Check if two objects just started colliding during this frame.'),
        _('_PARAM0_ started colliding with _PARAM2_'),
        _('Collision'),
        'JsPlatform/Extensions/physics3d.svg',
        'JsPlatform/Extensions/physics3d.svg'
      )
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addCodeOnlyParameter('conditionInverted', '')
      .getCodeExtraInformation()
      .addIncludeFile('Extensions/Physics3DBehavior/Physics3DTools.js')
      .addIncludeFile(
        'Extensions/Physics3DBehavior/Physics3DRuntimeBehavior.js'
      )
      .setFunctionName('gdjs.physics3d.haveObjectsStartedColliding');

    extension
      .addCondition(
        'CollisionStopped',
        _('Collision stopped'),
        _('Check if two objects just stopped colliding at this frame.'),
        _('_PARAM0_ stopped colliding with _PARAM2_'),
        _('Collision'),
        'JsPlatform/Extensions/physics3d.svg',
        'JsPlatform/Extensions/physics3d.svg'
      )
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addCodeOnlyParameter('conditionInverted', '')
      .getCodeExtraInformation()
      .addIncludeFile('Extensions/Physics3DBehavior/Physics3DTools.js')
      .addIncludeFile(
        'Extensions/Physics3DBehavior/Physics3DRuntimeBehavior.js'
      )
      .setFunctionName('gdjs.physics3d.haveObjectsStoppedColliding');

    {
      const behavior = new gd.BehaviorJsImplementation();
      behavior.updateProperty = function (
        behaviorContent,
        propertyName,
        newValue
      ) {
        if (propertyName === 'physics3D') {
          behaviorContent
            .getOrCreateChild('physics3D')
            .setStringValue(newValue);
          return true;
        }

        if (propertyName === 'jumpHeight') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('jumpHeight')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'jumpSustainTime') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('jumpSustainTime')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gravity') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gravity')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'fallingSpeedMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('fallingSpeedMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'forwardAcceleration') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('forwardAcceleration')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'forwardDeceleration') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('forwardDeceleration')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'forwardSpeedMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('forwardSpeedMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'sidewaysAcceleration') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('sidewaysAcceleration')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'sidewaysDeceleration') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('sidewaysDeceleration')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'sidewaysSpeedMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('sidewaysSpeedMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'slopeMaxAngle') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('slopeMaxAngle')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'stairHeightMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('stairHeightMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'shouldBindObjectAndForwardAngle') {
          behaviorContent
            .getOrCreateChild('shouldBindObjectAndForwardAngle')
            .setBoolValue(newValue === '1');
          return true;
        }

        if (propertyName === 'canBePushed') {
          behaviorContent
            .getOrCreateChild('canBePushed')
            .setBoolValue(newValue === '1');
          return true;
        }

        return false;
      };
      behavior.getProperties = function (behaviorContent) {
        const behaviorProperties = new gd.MapStringPropertyDescriptor();

        behaviorProperties
          .getOrCreate('physics3D')
          .setValue(behaviorContent.getChild('physics3D').getStringValue())
          .setType('Behavior')
          .setLabel(_('3D physics'))
          .addExtraInfo('Physics3D::Physics3DBehavior');

        behaviorProperties
          .getOrCreate('jumpHeight')
          .setLabel(_('Jump height'))
          .setDescription(
            _(
              'Height reached by a jump when the jump key is held during the whole jump sustain time.'
            )
          )
          .setGroup(_('Jump'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setValue(
            behaviorContent.getChild('jumpHeight').getDoubleValue().toString(10)
          );

        behaviorProperties
          .getOrCreate('jumpSustainTime')
          .setLabel(_('Jump sustain time'))
          .setGroup(_('Jump'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getSecond())
          .setValue(
            behaviorContent
              .getChild('jumpSustainTime')
              .getDoubleValue()
              .toString(10)
          )
          .setDescription(
            _(
              'How long holding the jump key keeps the initial jump speed, so that longer presses jump higher. Use 0 for fixed-height jumps.'
            )
          );

        behaviorProperties
          .getOrCreate('gravity')
          .setLabel(_('Gravity'))
          .setDescription(
            _(
              'How fast the character accelerates downwards while jumping or falling.'
            )
          )
          .setGroup(_('Jump'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelAcceleration())
          .setValue(
            behaviorContent.getChild('gravity').getDoubleValue().toString(10)
          );

        behaviorProperties
          .getOrCreate('fallingSpeedMax')
          .setLabel(_('Max. falling speed'))
          .setGroup(_('Jump'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelSpeed())
          .setValue(
            behaviorContent
              .getChild('fallingSpeedMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('forwardAcceleration')
          .setLabel(_('Forward acceleration'))
          .setDescription(
            _(
              'How fast the character reaches its maximum speed when starting to move forward or backward.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelAcceleration())
          .setValue(
            behaviorContent
              .getChild('forwardAcceleration')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('forwardDeceleration')
          .setLabel(_('Forward deceleration'))
          .setDescription(
            _(
              'How fast the character stops moving forward or backward when no direction is pressed.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelAcceleration())
          .setValue(
            behaviorContent
              .getChild('forwardDeceleration')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('forwardSpeedMax')
          .setLabel(_('Max. forward speed'))
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelSpeed())
          .setValue(
            behaviorContent
              .getChild('forwardSpeedMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('sidewaysAcceleration')
          .setLabel(_('Sideways acceleration'))
          .setDescription(
            _(
              'How fast the character reaches its maximum speed when starting to move sideways.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelAcceleration())
          .setValue(
            behaviorContent
              .getChild('sidewaysAcceleration')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('sidewaysDeceleration')
          .setLabel(_('Sideways deceleration'))
          .setDescription(
            _(
              'How fast the character stops moving sideways when no direction is pressed.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelAcceleration())
          .setValue(
            behaviorContent
              .getChild('sidewaysDeceleration')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('sidewaysSpeedMax')
          .setLabel(_('Max. sideways speed'))
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixelSpeed())
          .setValue(
            behaviorContent
              .getChild('sidewaysSpeedMax')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('slopeMaxAngle')
          .setLabel(_('Slope max. angle'))
          .setDescription(
            _(
              'Steepest slope the character can walk up. Must be at least 0 and under 90.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
          .setValue(
            behaviorContent
              .getChild('slopeMaxAngle')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('stairHeightMax')) {
          behaviorContent.addChild('stairHeightMax').setDoubleValue(20);
        }
        behaviorProperties
          .getOrCreate('stairHeightMax')
          .setLabel(_('Max. stair height'))
          .setDescription(
            _('Tallest step the character can walk up without jumping.')
          )
          .setGroup(_('Walk'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setValue(
            behaviorContent
              .getChild('stairHeightMax')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('shouldBindObjectAndForwardAngle')
          .setLabel(_('Keep object angle and forward direction the same'))
          .setDescription(
            _(
              'The character moves forward in the direction the object faces. Disable it to set the forward direction separately from the object angle.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Boolean')
          .setValue(
            behaviorContent
              .getChild('shouldBindObjectAndForwardAngle')
              .getBoolValue()
              ? 'true'
              : 'false'
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('canBePushed')) {
          behaviorContent.addChild('canBePushed').setBoolValue(true);
        }
        behaviorProperties
          .getOrCreate('canBePushed')
          .setLabel(_('Can be pushed by other characters'))
          .setDescription(
            _(
              'Lets other characters push this one when walking into it. When disabled, it blocks them.'
            )
          )
          .setGroup(_('Walk'))
          .setType('Boolean')
          .setValue(
            behaviorContent.getChild('canBePushed').getBoolValue()
              ? 'true'
              : 'false'
          )
          .setAdvanced(true);

        return behaviorProperties;
      };

      behavior.initializeContent = function (behaviorContent) {
        behaviorContent.addChild('physics3D').setStringValue('');
        behaviorContent.addChild('jumpHeight').setDoubleValue(200);
        behaviorContent.addChild('jumpSustainTime').setDoubleValue(0.2);
        behaviorContent.addChild('gravity').setDoubleValue(1000);
        behaviorContent.addChild('fallingSpeedMax').setDoubleValue(700);
        behaviorContent.addChild('forwardAcceleration').setDoubleValue(1200);
        behaviorContent.addChild('forwardDeceleration').setDoubleValue(1200);
        behaviorContent.addChild('forwardSpeedMax').setDoubleValue(600);
        behaviorContent.addChild('sidewaysAcceleration').setDoubleValue(800);
        behaviorContent.addChild('sidewaysDeceleration').setDoubleValue(800);
        behaviorContent.addChild('sidewaysSpeedMax').setDoubleValue(400);
        behaviorContent.addChild('slopeMaxAngle').setDoubleValue(50);
        behaviorContent.addChild('stairHeightMax').setDoubleValue(20);
        behaviorContent
          .addChild('shouldBindObjectAndForwardAngle')
          .setBoolValue(true);
        behaviorContent.addChild('canBePushed').setBoolValue(true);
      };

      const aut = extension
        .addBehavior(
          'PhysicsCharacter3D',
          _('3D physics character'),
          'PhysicsCharacter3D',
          _(
            'Allow an object to jump and run on platforms that have the 3D physics behavior' +
              '(and which are generally set to "Static" as type, unless the platform is animated/moved in events).\n' +
              '\n' +
              'This behavior is usually used with one or more "mapper" behavior to let the player move it.'
          ),
          '',
          'JsPlatform/Extensions/physics_character3d.svg',
          'PhysicsCharacter3D',
          //@ts-ignore The class hierarchy is incorrect leading to a type error, but this is valid.
          behavior,
          new gd.BehaviorsSharedData()
        )
        .addIncludeFile(
          'Extensions/Physics3DBehavior/PhysicsCharacter3DRuntimeBehavior.js'
        );

      aut
        .addScopedAction(
          'SimulateForwardKey',
          _('Simulate move forward key press'),
          _('Simulate a press of the move forward key.'),
          _('Simulate pressing Forward key for _PARAM0_'),
          _('Character controls'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('simulateForwardKey');

      aut
        .addScopedAction(
          'SimulateBackwardKey',
          _('Simulate move backward key press'),
          _('Simulate a press of the move backward key.'),
          _('Simulate pressing Backward key for _PARAM0_'),
          _('Character controls'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('simulateBackwardKey');

      aut
        .addScopedAction(
          'SimulateRightKey',
          _('Simulate move right key press'),
          _('Simulate a press of the move right key.'),
          _('Simulate pressing Right key for _PARAM0_'),
          _('Character controls'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('simulateRightKey');

      aut
        .addScopedAction(
          'SimulateLeftKey',
          _('Simulate move left key press'),
          _('Simulate a press of the move left key.'),
          _('Simulate pressing Left key for _PARAM0_'),
          _('Character controls'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('simulateLeftKey');

      aut
        .addScopedAction(
          'SimulateJumpKey',
          _('Simulate jump key press'),
          _('Simulate a press of the jump key.'),
          _('Simulate pressing Jump key for _PARAM0_'),
          _('Character controls'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('simulateJumpKey');

      aut
        .addScopedAction(
          'SimulateStick',
          _('Simulate stick control'),
          _('Simulate a stick control.'),
          _(
            'Simulate a stick control for _PARAM0_ with a _PARAM2_ angle and a _PARAM3_ force'
          ),
          _('Character controls'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .addParameter('expression', _('Stick angle (in degrees)'))
        .setParameterLongDescription(
          _(
            'A stick angle for a 3D Physics character of 0° means the object will move to the right, 90° backward and -90° (or 270°) forward.'
          )
        )
        .addParameter('expression', _('Stick force (between 0 and 1)'))
        .setHint(
          _(
            "Simulating a stick control is usually used for connecting gamepads. For NPCs, it's usually better to rotate them toward target & simulate forward key instead."
          )
        )
        .markAsAdvanced()
        .setFunctionName('simulateStick');

      aut
        .addScopedAction(
          'SetCanJump',
          _('Allow jumping again'),
          _(
            "When this action is executed, the object is able to jump again, even if it is in the air: this can be useful to allow a double jump for example. This is not a permanent effect: you must call again this action every time you want to allow the object to jump (apart if it's on the floor)."
          ),
          _('Allow _PARAM0_ to jump again'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .markAsSimple()
        .setFunctionName('setCanJump');

      aut
        .addScopedAction(
          'SetCanNotAirJump',
          _('Forbid jumping again in the air'),
          _(
            'This revokes the effect of "Allow jumping again". The object is made unable to jump while in mid air. This has no effect if the object is not in the air.'
          ),
          _('Forbid _PARAM0_ to air jump'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('setCanNotAirJump');

      aut
        .addScopedAction(
          'AbortJump',
          _('Abort jump'),
          _(
            "Abort the current jump and stop the object vertically. This action doesn't have any effect when the character is not jumping."
          ),
          _('Abort the current jump of _PARAM0_'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('abortJump');

      aut
        .addScopedCondition(
          'CanJump',
          _('Can jump'),
          _('Check if the object can jump.'),
          _('_PARAM0_ can jump'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .markAsSimple()
        .setFunctionName('canJump');

      aut
        .addScopedCondition(
          'IsMovingEvenALittle',
          _('Is moving'),
          _(
            'Check if the object is moving (whether it is on the floor or in the air).'
          ),
          _('_PARAM0_ is moving'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .markAsSimple()
        .setFunctionName('isMovingEvenALittle');

      aut
        .addScopedCondition(
          'IsOnFloor',
          _('Is on floor'),
          _('Check if the object is on a platform.'),
          _('_PARAM0_ is on floor'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .markAsSimple()
        .setFunctionName('isOnFloor');

      aut
        .addScopedCondition(
          'IsJumping',
          _('Is jumping'),
          _('Check if the object is jumping.'),
          _('_PARAM0_ is jumping'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .markAsSimple()
        .setFunctionName('isJumping');

      aut
        .addScopedCondition(
          'IsFalling',
          _('Is falling'),
          _(
            'Check if the object is falling.\nNote that the object can be flagged as jumping and falling at the same time: at the end of a jump, the fall speed becomes higher than the jump speed.'
          ),
          _('_PARAM0_ is falling'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('isFalling');

      aut
        .addScopedCondition(
          'ShouldBindObjectAndForwardAngle',
          _('Should bind object and forward angle'),
          _(
            'Check if the object angle and forward angle should be kept the same.'
          ),
          _('Keep _PARAM0_ angle and forward angle the same'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .getCodeExtraInformation()
        .setFunctionName('shouldBindObjectAndForwardAngle');

      aut
        .addScopedAction(
          'SetShouldBindObjectAndForwardAngle',
          _('Should bind object and forward angle'),
          _(
            'Enable or disable keeping the object angle and forward angle the same.'
          ),
          _('Should bind _PARAM0_ angle and forward angle: _PARAM2_'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .addParameter(
          'yesorno',
          _('Keep object angle and forward direction the same'),
          '',
          false
        )
        .setDefaultValue('false')
        .getCodeExtraInformation()
        .setFunctionName('setShouldBindObjectAndForwardAngle');

      aut
        .addScopedCondition(
          'IsForwardAngleAround',
          _('Forward angle'),
          _('Compare the angle used by the character to go forward.'),
          _('Forward angle of _PARAM0_ is _PARAM2_ ± _PARAM3_°'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .addParameter('expression', _('Angle (in degrees)'))
        .addParameter('expression', _('Tolerance (in degrees)'))
        .setFunctionName('isForwardAngleAround');

      aut
        .addScopedAction(
          'SetForwardAngle',
          _('Forward angle'),
          _('Change the angle used by the character to go forward.'),
          _('the forward angle'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Angle (in degrees)')
          )
        )
        .setFunctionName('setForwardAngle')
        .setGetter('getForwardAngle');

      aut
        .addExpression(
          'ForwardAngle',
          _('Forward angle of the character'),
          _('Return the angle used by the character to go forward.'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .setFunctionName('getForwardAngle');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'CurrentForwardSpeed',
          _('Current forward speed'),
          _(
            'the current forward speed of the object. The object moves backward with negative values and forward with positive ones'
          ),
          _('the current forward speed'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setCurrentForwardSpeed')
        .setGetter('getCurrentForwardSpeed');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'ForwardAcceleration',
          _('Forward acceleration'),
          _('the forward acceleration of an object'),
          _('the forward acceleration'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Acceleration (in pixels per second per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setForwardAcceleration')
        .setGetter('getForwardAcceleration');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'ForwardDeceleration',
          _('Forward deceleration'),
          _('the forward deceleration of an object'),
          _('the forward deceleration'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Deceleration (in pixels per second per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setForwardDeceleration')
        .setGetter('getForwardDeceleration');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'ForwardSpeedMax',
          _('Forward max speed'),
          _('the forward max speed of the object'),
          _('the forward max speed'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setForwardSpeedMax')
        .setGetter('getForwardSpeedMax');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'CurrentSidewaysSpeed',
          _('Current sideways speed'),
          _(
            'the current sideways speed of the object. The object moves to the left with negative values and to the right with positive ones'
          ),
          _('the current sideways speed'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setCurrentSidewaysSpeed')
        .setGetter('getCurrentSidewaysSpeed');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'SidewaysAcceleration',
          _('Sideways acceleration'),
          _('the sideways acceleration of an object'),
          _('the sideways acceleration'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Acceleration (in pixels per second per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setSidewaysAcceleration')
        .setGetter('getSidewaysAcceleration');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'SidewaysDeceleration',
          _('Sideways deceleration'),
          _('the sideways deceleration of an object'),
          _('the sideways deceleration'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Deceleration (in pixels per second per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setSidewaysDeceleration')
        .setGetter('getSidewaysDeceleration');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'SidewaysSpeedMax',
          _('Sideways max speed'),
          _('the sideways max speed of the object'),
          _('the sideways max speed'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setSidewaysSpeedMax')
        .setGetter('getSidewaysSpeedMax');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'CurrentFallSpeed',
          _('Current falling speed'),
          _(
            'the current falling speed of the object. Its value is always positive.'
          ),
          _('the current falling speed'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed to compare to (in pixels per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setCurrentFallSpeed')
        .setGetter('getCurrentFallSpeed');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'CurrentJumpSpeed',
          _('Current jump speed'),
          _(
            'the current jump speed of the object. Its value is always positive.'
          ),
          _('the current jump speed'),
          _('Character state'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed to compare to (in pixels per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setCurrentJumpSpeed')
        .setGetter('getCurrentJumpSpeed');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'JumpSpeed',
          _('Jump speed'),
          _('the jump speed of an object. Its value is always positive'),
          _('the jump speed'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Speed (in pixels per second)')
          )
        )
        .setFunctionName('setJumpSpeed')
        .setGetter('getJumpSpeed');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'JumpSustainTime',
          _('Jump sustain time'),
          _(
            'the jump sustain time of an object. This is the time during which keeping the jump button held allow the initial jump speed to be maintained'
          ),
          _('the jump sustain time'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Duration (in seconds)')
          )
        )
        .setFunctionName('setJumpSustainTime')
        .setGetter('getJumpSustainTime');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'Gravity',
          _('Gravity'),
          _('the gravity applied on an object'),
          _('the gravity'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Gravity (in pixels per second per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('setGravity')
        .setGetter('getGravity');

      aut
        .addExpressionAndCondition(
          'number',
          'FallingSpeedMax',
          _('Maximum falling speed'),
          _('the maximum falling speed of an object'),
          _('the maximum falling speed'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Max speed (in pixels per second)')
          )
        )
        .markAsAdvanced()
        .setFunctionName('getMaxFallingSpeed');

      aut
        .addScopedAction(
          'FallingSpeedMax',
          _('Maximum falling speed'),
          _('Change the maximum falling speed of an object.'),
          _('the maximum falling speed'),
          _('Character configuration'),
          'JsPlatform/Extensions/physics_character3d.svg',
          'JsPlatform/Extensions/physics_character3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
        .useStandardOperatorParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Max speed (in pixels per second)')
          )
        )
        .addParameter(
          'yesorno',
          _('If jumping, try to preserve the current speed in the air')
        )
        .markAsAdvanced()
        .setFunctionName('setMaxFallingSpeed')
        .setGetter('getMaxFallingSpeed');
    }

    {
      const behavior = new gd.BehaviorJsImplementation();
      behavior.updateProperty = function (
        behaviorContent,
        propertyName,
        newValue
      ) {
        if (propertyName === 'physics3D') {
          behaviorContent
            .getOrCreateChild('physics3D')
            .setStringValue(newValue);
          return true;
        }

        if (propertyName === 'steerAngleMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('steerAngleMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'beginningSteerSpeed') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('beginningSteerSpeed')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'endSteerSpeed') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('endSteerSpeed')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'engineTorqueMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('engineTorqueMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'engineSpeedMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('engineSpeedMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'engineInertia') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('engineInertia')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'reverseGearRatio1') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('reverseGearRatio1')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearRatio1') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearRatio1')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearRatio2') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearRatio2')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearRatio3') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearRatio3')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearRatio4') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearRatio4')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearRatio5') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearRatio5')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearRatio6') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearRatio6')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'wheelRadius') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('wheelRadius')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'wheelWidth') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('wheelWidth')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'backWheelOffsetX') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('backWheelOffsetX')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'frontWheelOffsetX') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('frontWheelOffsetX')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'wheelOffsetY') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('wheelOffsetY')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'wheelOffsetZ') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('wheelOffsetZ')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'brakeTorqueMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('brakeTorqueMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'handBrakeTorqueMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('handBrakeTorqueMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'hasBackWheelDrive') {
          behaviorContent
            .getOrCreateChild('hasBackWheelDrive')
            .setBoolValue(newValue === '1');
          return true;
        }

        if (propertyName === 'hasFrontWheelDrive') {
          behaviorContent
            .getOrCreateChild('hasFrontWheelDrive')
            .setBoolValue(newValue === '1');
          return true;
        }

        if (propertyName === 'pitchRollAngleMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('pitchRollAngleMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'steerReturnSpeed') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('steerReturnSpeed')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'corneringForceMax') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('corneringForceMax')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'suspensionTravel') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('suspensionTravel')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'suspensionFrequency') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('suspensionFrequency')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'suspensionDamping') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('suspensionDamping')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearSwitchDuration') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearSwitchDuration')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearShiftUpEngineSpeed') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearShiftUpEngineSpeed')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        if (propertyName === 'gearShiftDownEngineSpeed') {
          const newValueAsNumber = parseFloat(newValue);
          if (newValueAsNumber !== newValueAsNumber) return false;
          behaviorContent
            .getOrCreateChild('gearShiftDownEngineSpeed')
            .setDoubleValue(newValueAsNumber);
          return true;
        }

        return false;
      };
      behavior.getProperties = function (behaviorContent) {
        const behaviorProperties = new gd.MapStringPropertyDescriptor();

        behaviorProperties
          .getOrCreate('physics3D')
          .setValue(behaviorContent.getChild('physics3D').getStringValue())
          .setType('Behavior')
          .setLabel(_('3D physics'))
          .addExtraInfo('Physics3D::Physics3DBehavior');

        behaviorProperties
          .getOrCreate('steerAngleMax')
          .setLabel(_('Max steer angle'))
          .setDescription(
            _(
              'Maximum angle the front wheels can turn. Higher values allow tighter turns.'
            )
          )
          .setGroup(_('Steering'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
          .setValue(
            behaviorContent
              .getChild('steerAngleMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('beginningSteerSpeed')
          .setLabel(_('Beginning steer speed'))
          .setDescription(
            _(
              'How fast the wheels turn when steering starts from straight. The speed then changes progressively towards "End steer speed".'
            )
          )
          .setGroup(_('Steering'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getAngularSpeed())
          .setValue(
            behaviorContent
              .getChild('beginningSteerSpeed')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('endSteerSpeed')
          .setLabel(_('End steer speed'))
          .setDescription(
            _(
              'How fast the wheels turn when they are close to the max steer angle. A low value makes sharp turns take longer to reach.'
            )
          )
          .setGroup(_('Steering'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getAngularSpeed())
          .setValue(
            behaviorContent
              .getChild('endSteerSpeed')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('engineTorqueMax')
          .setLabel(_('Max engine torque'))
          .setGroup(_('Speed'))
          .setType('Number')
          .setDescription(
            _(
              'Strength of the engine, in N·m. Higher values accelerate faster, climb steeper slopes and push heavier obstacles.'
            )
          )
          .setValue(
            behaviorContent
              .getChild('engineTorqueMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('engineSpeedMax')
          .setLabel(_('Max engine speed'))
          .setDescription(
            _(
              'Maximum rotation speed of the engine, in RPM. Together with the gear ratios, it limits the top speed of the car.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('engineSpeedMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('engineInertia')
          .setLabel(_('Engine inertia'))
          .setGroup(_('Speed'))
          .setType('Number')
          .setDescription(
            _(
              'Resistance of the engine to speed changes, in kg·m². Higher values make the car accelerate more slowly.'
            )
          )
          .setValue(
            behaviorContent
              .getChild('engineInertia')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('reverseGearRatio1')
          .setLabel(_('Reverse gear ratio'))
          .setDescription(
            _(
              'Ratio used when driving backwards. Must be negative: the further from 0, the more acceleration but the lower the top speed.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('reverseGearRatio1')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('gearRatio1')
          .setLabel(_('1st gear ratio'))
          .setDescription(
            _(
              'Higher ratios give more acceleration but a lower top speed. Must be positive.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent.getChild('gearRatio1').getDoubleValue().toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('gearRatio2')
          .setLabel(_('2nd gear ratio'))
          .setDescription(
            _(
              'Higher ratios give more acceleration but a lower top speed. Must be lower than the previous gear ratio. Use 0 for an unused gear.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent.getChild('gearRatio2').getDoubleValue().toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('gearRatio3')
          .setLabel(_('3rd gear ratio'))
          .setDescription(
            _(
              'Higher ratios give more acceleration but a lower top speed. Must be lower than the previous gear ratio. Use 0 for an unused gear.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent.getChild('gearRatio3').getDoubleValue().toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('gearRatio4')
          .setLabel(_('4th gear ratio'))
          .setDescription(
            _(
              'Higher ratios give more acceleration but a lower top speed. Must be lower than the previous gear ratio. Use 0 for an unused gear.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent.getChild('gearRatio4').getDoubleValue().toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('gearRatio5')
          .setLabel(_('5th gear ratio'))
          .setDescription(
            _(
              'Higher ratios give more acceleration but a lower top speed. Must be lower than the previous gear ratio. Use 0 for an unused gear.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent.getChild('gearRatio5').getDoubleValue().toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('gearRatio6')
          .setLabel(_('6th gear ratio'))
          .setDescription(
            _(
              'Higher ratios give more acceleration but a lower top speed. Must be lower than the previous gear ratio. Use 0 for an unused gear.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent.getChild('gearRatio6').getDoubleValue().toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('wheelRadius')
          .setLabel(_('Wheel radius'))
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setValue(
            behaviorContent
              .getChild('wheelRadius')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('wheelWidth')
          .setLabel(_('Wheel width'))
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setValue(
            behaviorContent.getChild('wheelWidth').getDoubleValue().toString(10)
          );

        behaviorProperties
          .getOrCreate('backWheelOffsetX')
          .setLabel(_('Back wheel offset X'))
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setDescription(
            _(
              'Shifts the back wheels along the length of the car. Positive values move them outwards.'
            )
          )
          .setValue(
            behaviorContent
              .getChild('backWheelOffsetX')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('frontWheelOffsetX')
          .setLabel(_('Front wheel offset X'))
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setDescription(
            _(
              'Shifts the front wheels along the length of the car. Positive values move them outwards.'
            )
          )
          .setValue(
            behaviorContent
              .getChild('frontWheelOffsetX')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('wheelOffsetY')
          .setLabel(_('Wheel offset Y'))
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setDescription(
            _(
              'Shifts the wheels sideways. Positive values move them outwards, away from the car body.'
            )
          )
          .setValue(
            behaviorContent
              .getChild('wheelOffsetY')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('wheelOffsetZ')
          .setLabel(_('Wheel offset Z'))
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setDescription(
            _(
              'Shifts the wheels vertically. Positive values move them down, away from the car body.'
            )
          )
          .setValue(
            behaviorContent
              .getChild('wheelOffsetZ')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('brakeTorqueMax')
          .setLabel(_('Brake max torque'))
          .setDescription(
            _(
              'Strength of the brakes on each wheel, in N·m. Higher values stop the car faster.'
            )
          )
          .setGroup(_('Brakes'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('brakeTorqueMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('handBrakeTorqueMax')
          .setLabel(_('Hand brake max torque'))
          .setDescription(
            _(
              'Strength of the hand brake, in N·m. It only brakes the back wheels.'
            )
          )
          .setGroup(_('Brakes'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('handBrakeTorqueMax')
              .getDoubleValue()
              .toString(10)
          );

        behaviorProperties
          .getOrCreate('hasBackWheelDrive')
          .setValue(
            behaviorContent.getChild('hasBackWheelDrive').getBoolValue()
              ? 'true'
              : 'false'
          )
          .setType('Boolean')
          .setLabel(_('Back wheel drive'))
          .setDescription(
            _(
              'The engine drives the back wheels. Enable it with "Front wheel drive" for a four-wheel drive.'
            )
          )
          .setGroup(_('Wheels'))
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('hasFrontWheelDrive')
          .setValue(
            behaviorContent.getChild('hasFrontWheelDrive').getBoolValue()
              ? 'true'
              : 'false'
          )
          .setType('Boolean')
          .setLabel(_('Front wheel drive'))
          .setDescription(
            _(
              'The engine drives the front wheels. Enable it with "Back wheel drive" for a four-wheel drive.'
            )
          )
          .setGroup(_('Wheels'))
          .setAdvanced(true);

        behaviorProperties
          .getOrCreate('pitchRollAngleMax')
          .setLabel(_('Pitch and roll max angle'))
          .setDescription(
            _(
              'Maximum angle the car can tilt forwards, backwards or sideways, to prevent it from flipping over.'
            )
          )
          .setGroup('')
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getDegreeAngle())
          .setValue(
            behaviorContent
              .getChild('pitchRollAngleMax')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('steerReturnSpeed')) {
          behaviorContent.addChild('steerReturnSpeed').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('steerReturnSpeed')
          .setLabel(_('Steer return speed'))
          .setDescription(
            _(
              'How fast the wheels straighten when the steering is released. Use 0 to straighten them instantly.'
            )
          )
          .setGroup(_('Steering'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getAngularSpeed())
          .setValue(
            behaviorContent
              .getChild('steerReturnSpeed')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('corneringForceMax')) {
          behaviorContent.addChild('corneringForceMax').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('corneringForceMax')
          .setLabel(_('Max cornering force (in g)'))
          .setDescription(
            _(
              'Reduces the steer angle as the speed increases, to keep turning under this force. Around 2 feels like an arcade racing game. Use 0 for no limit.'
            )
          )
          .setGroup(_('Steering'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('corneringForceMax')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('suspensionTravel')) {
          behaviorContent.addChild('suspensionTravel').setDoubleValue(0);
        }
        behaviorProperties
          .getOrCreate('suspensionTravel')
          .setLabel(_('Suspension travel'))
          .setDescription(
            _(
              'How much the wheels can move up and down. Use 0 for half of the wheel radius.'
            )
          )
          .setGroup(_('Wheels'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getPixel())
          .setValue(
            behaviorContent
              .getChild('suspensionTravel')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('suspensionFrequency')) {
          behaviorContent.addChild('suspensionFrequency').setDoubleValue(1.5);
        }
        behaviorProperties
          .getOrCreate('suspensionFrequency')
          .setLabel(_('Suspension frequency (in Hz)'))
          .setDescription(
            _(
              'The stiffness of the suspension. Increase it with the gravity scale, otherwise the car rests on its suspension stops.'
            )
          )
          .setGroup(_('Wheels'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('suspensionFrequency')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('suspensionDamping')) {
          behaviorContent.addChild('suspensionDamping').setDoubleValue(0.5);
        }
        behaviorProperties
          .getOrCreate('suspensionDamping')
          .setLabel(_('Suspension damping'))
          .setDescription(
            _('How fast the suspension stops bouncing. 1 removes any bounce.')
          )
          .setGroup(_('Wheels'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('suspensionDamping')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('gearSwitchDuration')) {
          behaviorContent.addChild('gearSwitchDuration').setDoubleValue(0.5);
        }
        behaviorProperties
          .getOrCreate('gearSwitchDuration')
          .setLabel(_('Gear switch duration'))
          .setDescription(
            _('The time without engine power when switching gears.')
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setMeasurementUnit(gd.MeasurementUnit.getSecond())
          .setValue(
            behaviorContent
              .getChild('gearSwitchDuration')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('gearShiftUpEngineSpeed')) {
          behaviorContent
            .addChild('gearShiftUpEngineSpeed')
            .setDoubleValue(4000);
        }
        behaviorProperties
          .getOrCreate('gearShiftUpEngineSpeed')
          .setLabel(_('Engine speed to shift up'))
          .setDescription(
            _(
              'A higher gear is used when the engine speed goes over this value, in RPM.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('gearShiftUpEngineSpeed')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        if (!behaviorContent.hasChild('gearShiftDownEngineSpeed')) {
          behaviorContent
            .addChild('gearShiftDownEngineSpeed')
            .setDoubleValue(2000);
        }
        behaviorProperties
          .getOrCreate('gearShiftDownEngineSpeed')
          .setLabel(_('Engine speed to shift down'))
          .setDescription(
            _(
              'A lower gear is used when the engine speed drops under this value, in RPM.'
            )
          )
          .setGroup(_('Speed'))
          .setType('Number')
          .setValue(
            behaviorContent
              .getChild('gearShiftDownEngineSpeed')
              .getDoubleValue()
              .toString(10)
          )
          .setAdvanced(true);

        return behaviorProperties;
      };

      behavior.initializeContent = function (behaviorContent) {
        behaviorContent.addChild('physics3D').setStringValue('');
        behaviorContent.addChild('steerAngleMax').setDoubleValue(70);
        behaviorContent.addChild('beginningSteerSpeed').setDoubleValue(140);
        behaviorContent.addChild('endSteerSpeed').setDoubleValue(10);
        behaviorContent.addChild('engineTorqueMax').setDoubleValue(4500);
        behaviorContent.addChild('engineSpeedMax').setDoubleValue(6000);
        behaviorContent.addChild('engineInertia').setDoubleValue(0.5);
        behaviorContent.addChild('reverseGearRatio1').setDoubleValue(-2.9);
        behaviorContent.addChild('gearRatio1').setDoubleValue(2.66);
        behaviorContent.addChild('gearRatio2').setDoubleValue(1.78);
        behaviorContent.addChild('gearRatio3').setDoubleValue(1.3);
        behaviorContent.addChild('gearRatio4').setDoubleValue(1);
        behaviorContent.addChild('gearRatio5').setDoubleValue(0.74);
        behaviorContent.addChild('gearRatio6').setDoubleValue(0);
        behaviorContent.addChild('backWheelOffsetX').setDoubleValue(0);
        behaviorContent.addChild('frontWheelOffsetX').setDoubleValue(0);
        behaviorContent.addChild('wheelOffsetY').setDoubleValue(0);
        behaviorContent.addChild('wheelOffsetZ').setDoubleValue(0);
        behaviorContent.addChild('wheelRadius').setDoubleValue(10);
        behaviorContent.addChild('wheelWidth').setDoubleValue(5);
        behaviorContent.addChild('brakeTorqueMax').setDoubleValue(1500);
        behaviorContent.addChild('handBrakeTorqueMax').setDoubleValue(4000);
        behaviorContent.addChild('hasBackWheelDrive').setBoolValue(false);
        behaviorContent.addChild('hasFrontWheelDrive').setBoolValue(true);
        behaviorContent.addChild('pitchRollAngleMax').setDoubleValue(90);
        behaviorContent.addChild('steerReturnSpeed').setDoubleValue(0);
        behaviorContent.addChild('corneringForceMax').setDoubleValue(0);
        behaviorContent.addChild('suspensionTravel').setDoubleValue(0);
        behaviorContent.addChild('suspensionFrequency').setDoubleValue(1.5);
        behaviorContent.addChild('suspensionDamping').setDoubleValue(0.5);
        behaviorContent.addChild('gearSwitchDuration').setDoubleValue(0.5);
        behaviorContent.addChild('gearShiftUpEngineSpeed').setDoubleValue(4000);
        behaviorContent
          .addChild('gearShiftDownEngineSpeed')
          .setDoubleValue(2000);
      };
      const aut = extension
        .addBehavior(
          'PhysicsCar3D',
          _('3D physics car'),
          'PhysicsCar3D',
          _(
            "Simulate a realistic car using the 3D physics engine. This is mostly useful for the car controlled by the player (it's usually too complex for other cars in a game).\n" +
              '\n' +
              'This behavior is usually used with one or more "mapper" behavior to let the player move it.'
          ),
          '',
          'JsPlatform/Extensions/physics_car3d.svg',
          'PhysicsCar3D',
          //@ts-ignore The class hierarchy is incorrect leading to a type error, but this is valid.
          behavior,
          new gd.BehaviorsSharedData()
        )
        .addIncludeFile(
          'Extensions/Physics3DBehavior/PhysicsCar3DRuntimeBehavior.js'
        );

      aut
        .addScopedAction(
          'SimulateForwardKey',
          _('Simulate move forward key press'),
          _('Simulate a press of the move forward key.'),
          _('Simulate pressing Forward key for _PARAM0_'),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .setFunctionName('simulateForwardKey');

      aut
        .addScopedAction(
          'SimulateBackwardKey',
          _('Simulate move backward key press'),
          _('Simulate a press of the move backward key.'),
          _('Simulate pressing Backward key for _PARAM0_'),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .setFunctionName('simulateBackwardKey');

      aut
        .addScopedAction(
          'SimulateRightKey',
          _('Simulate move right key press'),
          _('Simulate a press of the move right key.'),
          _('Simulate pressing Right key for _PARAM0_'),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .setFunctionName('simulateRightKey');

      aut
        .addScopedAction(
          'SimulateLeftKey',
          _('Simulate move left key press'),
          _('Simulate a press of the move left key.'),
          _('Simulate pressing Left key for _PARAM0_'),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .setFunctionName('simulateLeftKey');

      aut
        .addScopedAction(
          'SimulateHandBrakeKey',
          _('Simulate hand brake key press'),
          _('Simulate a press of the hand brake key.'),
          _('Simulate pressing hand brake key for _PARAM0_'),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .setFunctionName('simulateHandBrakeKey');

      aut
        .addScopedAction(
          'SimulateAcceleratorStick',
          _('Simulate accelerator stick control'),
          _('Simulate an accelerator stick control.'),
          _(
            'Simulate an accelerator stick control for _PARAM0_ with a _PARAM2_ force'
          ),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .addParameter('expression', _('Stick force (between -1 and 1)'))
        .markAsAdvanced()
        .setFunctionName('simulateAcceleratorStick');

      aut
        .addScopedAction(
          'SimulateSteeringStick',
          _('Simulate steering stick control'),
          _('Simulate a steering stick control.'),
          _(
            'Simulate a steering stick control for _PARAM0_ with a _PARAM2_ force'
          ),
          _('Car controls'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .addParameter('expression', _('Stick force (between -1 and 1)'))
        .markAsAdvanced()
        .setFunctionName('simulateSteeringStick');

      aut
        .addExpressionAndCondition(
          'number',
          'SteerAngle',
          _('Steer angle'),
          _(
            'the current steer angle (in degree). The value is negative when cars turn left'
          ),
          _('the steer angle'),
          _('Car state'),
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Steer angle (in degree)')
          )
        )
        .setFunctionName('getSteerAngle');

      aut
        .addExpressionAndCondition(
          'number',
          'EngineSpeed',
          _('Engine speed'),
          _('the current engine speed (RPM)'),
          _('the engine speed'),
          _('Car state'),
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Engine speed (RPM)')
          )
        )
        .setFunctionName('getEngineSpeed');

      aut
        .addExpressionAndCondition(
          'number',
          'CurrentGear',
          _('Current gear'),
          _('the current gear (-1 = reverse, 0 = neutral, 1 = 1st gear)'),
          _('the current gear'),
          _('Car state'),
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(_('Current gear'))
        )
        .setFunctionName('getCurrentGear');

      aut
        .addScopedCondition(
          'IsOnFloor',
          _('Is on floor'),
          _('Check if any wheel is in contact with the ground.'),
          _('_PARAM0_ is on floor'),
          _('Car state'),
          'JsPlatform/Extensions/physics_car3d.svg',
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .markAsSimple()
        .setFunctionName('isOnFloor');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'EngineTorqueMax',
          _('Engine max torque'),
          _(
            'the engine max torque (N·m). It allows cars to climb steep slopes and push heavy obstacles'
          ),
          _('the engine max torque'),
          _('Car configuration'),
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Engine max torque (N·m)')
          )
        )
        .setFunctionName('setEngineTorqueMax')
        .setGetter('getEngineTorqueMax');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'EngineSpeedMax',
          _('Engine max speed'),
          _('the engine max speed (RPM)'),
          _('the engine max speed'),
          _('Car configuration'),
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Engine max speed (RPM)')
          )
        )
        .setFunctionName('setEngineSpeedMax')
        .setGetter('getEngineSpeedMax');

      aut
        .addExpressionAndConditionAndAction(
          'number',
          'EngineInertia',
          _('Engine inertia'),
          _('the engine inertia (kg·m²). It slows down car acceleration'),
          _('the engine inertia'),
          _('Car configuration'),
          'JsPlatform/Extensions/physics_car3d.svg'
        )
        .addParameter('object', _('Object'), '', false)
        .addParameter('behavior', _('Behavior'), 'PhysicsCar3D')
        .useStandardParameters(
          'number',
          gd.ParameterOptions.makeNewOptions().setDescription(
            _('Engine inertia (kg·m²)')
          )
        )
        .setFunctionName('setEngineInertia')
        .setGetter('getEngineInertia');
    }

    extension
      .addCondition(
        'IsObjectOnGivenFloor',
        _('Character is on given platform'),
        _('Check if a 3D physics character is on a given platform.'),
        _('_PARAM0_ is on platform _PARAM2_'),
        _('Collision'),
        'JsPlatform/Extensions/physics_car3d.svg',
        'JsPlatform/Extensions/physics_car3d.svg'
      )
      .addParameter('objectList', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'PhysicsCharacter3D')
      .addParameter('objectList', _('Platforms'), '', false)
      .addParameter('behavior', _('Behavior'), 'Physics3DBehavior')
      .addCodeOnlyParameter('conditionInverted', '')
      .setFunctionName('gdjs.physics3d.isOnPlatform')
      .addIncludeFile('Extensions/Physics3DBehavior/Physics3DTools.js');

    return extension;
  },

  runExtensionSanityTests: function (gd, extension) {
    const dummyBehavior = extension
      .getBehaviorMetadata('Physics3D::Physics3DBehavior')
      .get();
    const sharedData = extension
      .getBehaviorMetadata('Physics3D::Physics3DBehavior')
      .getSharedDataInstance();
    return [
      gd.ProjectHelper.sanityCheckBehaviorProperty(
        dummyBehavior,
        'density',
        '123'
      ),
      gd.ProjectHelper.sanityCheckBehaviorsSharedDataProperty(
        sharedData,
        'gravityY',
        '456'
      ),
      // Revert back
      gd.ProjectHelper.sanityCheckBehaviorsSharedDataProperty(
        sharedData,
        'gravityY',
        '0'
      ),
    ];
  },
};
