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
        'InterfaceElement',
        _('Interface element'),
        _(
          'Make objects part of the interface: they stop the clicks and touches from reaching the objects drawn under them, and dialogs take the keyboard and gamepad focus while they are shown.'
        ),
        'Florian Rival',
        'MIT'
      )
      .setShortDescription(
        'Interface objects blocking the clicks and touches, and dialogs taking the keyboard and gamepad focus.'
      )
      .setCategory('User interface')
      .setExtensionHelpPath(
        '/objects/custom-objects-prefab-template/interface-elements'
      )
      .setTags('interface, dialog, button, focus, click, touch');

    const interfaceElementBehavior = new gd.BehaviorJsImplementation();
    interfaceElementBehavior.updateProperty = function (
      behaviorContent,
      propertyName,
      newValue
    ) {
      if (
        propertyName === 'blocksPointer' ||
        propertyName === 'isModal' ||
        propertyName === 'focusParentCustomObject'
      ) {
        behaviorContent
          .getOrCreateChild(propertyName)
          .setBoolValue(newValue === '1' || newValue === 'true');
        return true;
      }
      return false;
    };
    interfaceElementBehavior.getProperties = function (behaviorContent) {
      // A property can be missing in content saved before it existed: use
      // the same default as the game.
      const getBoolValue = (
        /** @type {string} */ name,
        /** @type {boolean} */ defaultValue
      ) =>
        behaviorContent.hasChild(name)
          ? behaviorContent.getChild(name).getBoolValue()
          : defaultValue;
      const behaviorProperties = new gd.MapStringPropertyDescriptor();
      behaviorProperties
        .getOrCreate('blocksPointer')
        .setValue(getBoolValue('blocksPointer', true) ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Block the pointer'))
        .setDescription(
          _(
            'The objects drawn under this object are not clicked or touched where it is (with the condition "The cursor/touch is on an object").'
          )
        );
      behaviorProperties
        .getOrCreate('isModal')
        .setValue(getBoolValue('isModal', false) ? 'true' : 'false')
        .setType('boolean')
        .setLabel(_('Modal (takes the keyboard and gamepad focus)'))
        .setDescription(
          _(
            'When the object is shown, it takes the keyboard and gamepad focus (above the dialogs shown before it). When it is hidden or deleted, the focus goes back to the object that had it before.'
          )
        );
      behaviorProperties
        .getOrCreate('focusParentCustomObject')
        .setValue(
          getBoolValue('focusParentCustomObject', false) ? 'true' : 'false'
        )
        .setType('boolean')
        .setLabel(_('Give focus to the parent custom object'))
        .setDescription(
          _(
            'When enabled on a child of a custom object (like the panel of a dialog), the parent custom object holds keyboard and gamepad focus so all of its children can react.'
          )
        );
      return behaviorProperties;
    };
    interfaceElementBehavior.initializeContent = function (behaviorContent) {
      behaviorContent.addChild('blocksPointer').setBoolValue(true);
      behaviorContent.addChild('isModal').setBoolValue(false);
      behaviorContent.addChild('focusParentCustomObject').setBoolValue(false);
    };

    const behavior = extension
      .addBehavior(
        'InterfaceElement',
        _('Interface element'),
        'InterfaceElement',
        _(
          'Make the object part of the interface, like a button, a panel, a dialog or a full screen overlay under a dialog: the objects drawn under it are not clicked or touched where it is and, if it is modal, it takes the keyboard and gamepad focus while it is shown.'
        ),
        '',
        'res/conditions/surObjet24.png',
        'InterfaceElement',
        //@ts-ignore The class hierarchy is incorrect leading to a type error, but this is valid.
        interfaceElementBehavior,
        new gd.BehaviorsSharedData()
      )
      .setIncludeFile(
        'Extensions/InterfaceElement/interfaceelementruntimebehavior.js'
      );

    behavior
      .addScopedAction(
        'SetBlockingPointer',
        _('Block the pointer'),
        _(
          'Make the object block (or not) the clicks and touches for the objects drawn under it.'
        ),
        _('_PARAM0_ blocks the pointer: _PARAM2_'),
        _('Pointer'),
        'res/conditions/surObjet24.png',
        'res/conditions/surObjet.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .addParameter('yesorno', _('Block the pointer'))
      .setDefaultValue('yes')
      .getCodeExtraInformation()
      .setFunctionName('setBlockingPointer');

    behavior
      .addScopedCondition(
        'IsBlockingPointer',
        _('Blocks the pointer'),
        _(
          'Check if the object blocks the clicks and touches for the objects drawn under it.'
        ),
        _('_PARAM0_ blocks the pointer'),
        _('Pointer'),
        'res/conditions/surObjet24.png',
        'res/conditions/surObjet.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .getCodeExtraInformation()
      .setFunctionName('isBlockingPointer');

    behavior
      .addScopedAction(
        'TakeFocus',
        _('Take the keyboard and gamepad focus'),
        _(
          'Give the keyboard and gamepad focus to the object, above the objects having it before. A modal object takes it automatically when it is shown: use this action only for other cases.'
        ),
        _('_PARAM0_ takes the keyboard and gamepad focus'),
        _('Keyboard and gamepad focus'),
        'res/conditions/keyboard24.png',
        'res/conditions/keyboard.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .getCodeExtraInformation()
      .setFunctionName('takeFocus');

    behavior
      .addScopedAction(
        'ReleaseFocus',
        _('Release the keyboard and gamepad focus'),
        _(
          'Give the keyboard and gamepad focus back to the object that had it before this object took it. A modal object releases it automatically when it is hidden or deleted: use this action only for other cases, like a dialog still visible while it slides out.'
        ),
        _('_PARAM0_ releases the keyboard and gamepad focus'),
        _('Keyboard and gamepad focus'),
        'res/conditions/keyboard24.png',
        'res/conditions/keyboard.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .getCodeExtraInformation()
      .setFunctionName('releaseFocus');

    behavior
      .addScopedCondition(
        'IsFocused',
        _('Is focused'),
        _(
          'Check if this object currently holds keyboard and gamepad focus (it is the last modal object shown, or the last object that took focus). To check if an object inside a dialog can react to input, use "Has keyboard and gamepad focus".'
        ),
        _('_PARAM0_ is the focused interface element'),
        _('Keyboard and gamepad focus'),
        'res/conditions/keyboard24.png',
        'res/conditions/keyboard.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .getCodeExtraInformation()
      .setFunctionName('isFocused');

    behavior
      .addScopedCondition(
        'HasJustGainedFocus',
        _('Just gained focus'),
        _(
          'Check if this object just gained keyboard and gamepad focus (it was shown, or a modal dialog above it closed). Useful to select the first button of a dialog or restore the previous selection.'
        ),
        _('_PARAM0_ just gained keyboard and gamepad focus'),
        _('Keyboard and gamepad focus'),
        'res/conditions/keyboard24.png',
        'res/conditions/keyboard.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .getCodeExtraInformation()
      .setFunctionName('hasJustGainedFocus');

    behavior
      .addScopedCondition(
        'HasJustLostFocus',
        _('Just lost focus'),
        _(
          'Check if this object just lost keyboard and gamepad focus (it was hidden, or a modal dialog opened above it).'
        ),
        _('_PARAM0_ just lost keyboard and gamepad focus'),
        _('Keyboard and gamepad focus'),
        'res/conditions/keyboard24.png',
        'res/conditions/keyboard.png'
      )
      .addParameter('object', _('Object'), '', false)
      .addParameter('behavior', _('Behavior'), 'InterfaceElement')
      .getCodeExtraInformation()
      .setFunctionName('hasJustLostFocus');

    return extension;
  },
  runExtensionSanityTests: function (gd, extension) {
    return [];
  },
};
