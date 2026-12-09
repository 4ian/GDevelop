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
        'Effects',
        'Effects',
        'Lots of different effects to be used in your game.',
        'Various contributors from PixiJS, PixiJS filters and GDevelop',
        'MIT'
      )
      .setDimension('2D')
      .setShortDescription(
        'Visual effects: blur, glow, color adjust, outline, shadow, pixelate, CRT, reflection, displacement, and more.'
      )
      .setCategory('Visual effect')
      .setExtensionHelpPath('/interface/scene-editor/layer-effects');

    // ℹ️ You can declare an effect here. Please order the effects by alphabetical order.
    // This file is for common effects that are well-known/"battle-tested". If you have an
    // experimental effect, create an extension for it (copy this folder, rename "Effects" to something else,
    // and remove all the files and declaration of effects, or take a look at ExampleJsExtension).

    const adjustmentEffect = extension
      .addEffect('Adjustment')
      .setFullName(_('Adjustment'))
      .setDescription(
        _(
          'Adjust gamma, contrast, saturation, brightness, alpha or color-channel shift.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-adjustment.js')
      .addIncludeFile('Extensions/Effects/adjustment-pixi-filter.js');
    const adjustmentProperties = adjustmentEffect.getProperties();
    adjustmentProperties
      .getOrCreate('gamma')
      .setValue('1')
      .setLabel(_('Gamma'))
      .setType('number')
      .setDescription(
        _(
          'Brightens (above 1) or darkens (below 1) the mid-tones, leaving black and white unchanged. Between 0 and 5.'
        )
      );
    adjustmentProperties
      .getOrCreate('saturation')
      .setValue('1')
      .setLabel(_('Saturation'))
      .setType('number')
      .setDescription(
        _('Between 0 (grayscale) and 5 (very vivid). 1 changes nothing.')
      );
    adjustmentProperties
      .getOrCreate('contrast')
      .setValue('1')
      .setLabel(_('Contrast'))
      .setType('number')
      .setDescription(_('Between 0 (flat gray) and 5. 1 changes nothing.'));
    adjustmentProperties
      .getOrCreate('brightness')
      .setValue('1')
      .setLabel(_('Brightness'))
      .setType('number')
      .setDescription(
        _(
          'Multiplies the brightness, between 0 (black) and 5. 1 changes nothing.'
        )
      );
    adjustmentProperties
      .getOrCreate('red')
      .setValue('1')
      .setLabel(_('Red'))
      .setType('number')
      .setDescription(
        _(
          'Multiplies the red of every pixel, between 0 and 5. 1 changes nothing.'
        )
      );
    adjustmentProperties
      .getOrCreate('green')
      .setValue('1')
      .setLabel(_('Green'))
      .setType('number')
      .setDescription(
        _(
          'Multiplies the green of every pixel, between 0 and 5. 1 changes nothing.'
        )
      );
    adjustmentProperties
      .getOrCreate('blue')
      .setValue('1')
      .setLabel(_('Blue'))
      .setType('number')
      .setDescription(
        _(
          'Multiplies the blue of every pixel, between 0 and 5. 1 changes nothing.'
        )
      );
    adjustmentProperties
      .getOrCreate('alpha')
      .setValue('1')
      .setLabel(_('Alpha'))
      .setType('number')
      .setDescription(
        _('Opacity of the result, between 0 (transparent) and 1 (opaque).')
      );

    const advancedBloomEffect = extension
      .addEffect('AdvancedBloom')
      .setFullName(_('Advanced bloom'))
      .setDescription(_('Applies a bloom effect.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-kawase-blur.js')
      .addIncludeFile(
        'Extensions/Effects/pixi-filters/filter-advanced-bloom.js'
      )
      .addIncludeFile('Extensions/Effects/advanced-bloom-pixi-filter.js');
    const advancedBloomProperties = advancedBloomEffect.getProperties();
    advancedBloomProperties
      .getOrCreate('threshold')
      .setValue('0.5')
      .setLabel(_('Threshold'))
      .setType('number')
      .setDescription(
        _(
          'Brightness above which pixels glow, between 0 and 1. Lower values make more of the image glow.'
        )
      );
    advancedBloomProperties
      .getOrCreate('bloomScale')
      .setValue('0.7')
      .setLabel(_('Bloom scale'))
      .setType('number')
      .setDescription(
        _(
          'Intensity of the glow added around the bright parts, between 0 and 2.'
        )
      );
    advancedBloomProperties
      .getOrCreate('brightness')
      .setValue('0.7')
      .setLabel(_('Brightness'))
      .setType('number')
      .setDescription(
        _(
          'Multiplies the brightness of the image under the glow, between 0 and 2. 1 changes nothing.'
        )
      );
    advancedBloomProperties
      .getOrCreate('blur')
      .setValue('4')
      .setLabel(_('Blur'))
      .setType('number')
      .setDescription(_('How far the glow spreads, between 0 and 20.'));
    advancedBloomProperties
      .getOrCreate('quality')
      .setValue('7')
      .setLabel(_('Quality'))
      .setType('number')
      .setDescription(
        _(
          'Number of blur passes, between 1 and 20. Higher values give a smoother glow but are slower to render.'
        )
      );
    advancedBloomProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    const asciiEffect = extension
      .addEffect('Ascii')
      .setFullName(_('ASCII'))
      .setDescription(_('Render the image with ASCII characters only.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-ascii.js')
      .addIncludeFile('Extensions/Effects/ascii-pixi-filter.js');
    const asciiProperties = asciiEffect.getProperties();
    asciiProperties
      .getOrCreate('size')
      .setValue('8')
      .setLabel(_('Size'))
      .setType('number')
      .setDescription(
        _('Size of each character, in pixels, between 2 and 20.')
      );

    const bevelEffect = extension
      .addEffect('Bevel')
      .setFullName(_('Beveled edges'))
      .setDescription(_('Add beveled edges around the rendered image.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-bevel.js')
      .addIncludeFile('Extensions/Effects/bevel-pixi-filter.js');
    const bevelProperties = bevelEffect.getProperties();
    bevelProperties
      .getOrCreate('rotation')
      .setValue('1')
      .setLabel(_('Rotation'))
      .setType('number')
      .setDescription(
        _(
          'Direction of the bevel, in degrees between 0 and 360: turns the lit and shadowed edges around the image.'
        )
      );
    bevelProperties
      .getOrCreate('thickness')
      .setValue('2')
      .setLabel(_('Thickness'))
      .setType('number')
      .setDescription(
        _('Width of the beveled edges, in pixels, between 0 and 5.')
      );
    bevelProperties
      .getOrCreate('distance')
      .setValue('15')
      .setLabel(_('Distance (between 10 and 20)'))
      .setType('number');
    bevelProperties
      .getOrCreate('lightAlpha')
      .setValue('1')
      .setLabel(_('Light alpha'))
      .setType('number')
      .setDescription(_('Opacity of the lit edge, between 0 and 1.'));
    bevelProperties
      .getOrCreate('lightColor')
      .setValue('255;255;255')
      .setLabel(_('Light color'))
      .setType('color')
      .setDescription(_('Color of the edge facing the light.'));
    bevelProperties
      .getOrCreate('shadowColor')
      .setValue('0;0;0')
      .setLabel(_('Shadow color'))
      .setType('color')
      .setDescription(_('Color of the edge opposite to the light.'));
    bevelProperties
      .getOrCreate('shadowAlpha')
      .setValue('1')
      .setLabel(_('Shadow alpha'))
      .setType('number')
      .setDescription(_('Opacity of the shadowed edge, between 0 and 1.'));

    const blackAndWhiteEffect = extension
      .addEffect('BlackAndWhite')
      .setFullName(_('Black and White'))
      .setDescription(_('Alter the colors to make the image black and white'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/black-and-white-pixi-filter.js');
    const blackAndWhiteProperties = blackAndWhiteEffect.getProperties();
    blackAndWhiteProperties
      .getOrCreate('opacity')
      .setValue('1')
      .setLabel(_('Opacity'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the effect, between 0 (original colors) and 1 (fully black and white).'
        )
      );

    const blendingModeEffect = extension
      .addEffect('BlendingMode')
      .setFullName(_('Blending mode'))
      .setDescription(
        _('Alter the rendered image with the specified blend mode.')
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/blending-mode-pixi-filter.js');
    const blendingModeProperties = blendingModeEffect.getProperties();
    blendingModeProperties
      .getOrCreate('blendmode')
      .setValue('0')
      .setLabel(_('Mode'))
      .setType('number')
      .setDescription(
        _(
          'How the image is mixed with what is behind it: 0 for normal, 1 for add, 2 for multiply, 3 for screen.'
        )
      );
    blendingModeProperties
      .getOrCreate('opacity')
      .setValue('1')
      .setLabel(_('Opacity'))
      .setType('number')
      .setDescription(_('Between 0 (transparent) and 1 (opaque).'));

    const blurEffect = extension
      .addEffect('Blur')
      .setFullName(_('Blur (Gaussian, slow - prefer to use Kawase blur)'))
      .setDescription(
        _(
          'Blur the rendered image. This is slow, so prefer to use Kawase blur in most cases.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/blur-pixi-filter.js');
    const blurProperties = blurEffect.getProperties();
    blurProperties
      .getOrCreate('blur')
      .setValue('8')
      .setLabel(_('Blur intensity'))
      .setType('number');
    blurProperties
      .getOrCreate('quality')
      .setValue('1')
      .setLabel(_('Quality'))
      .setType('number')
      .setDescription(
        _(
          'Number of render passes. Higher values give a smoother blur but are slower to render.'
        )
      );
    blurProperties
      .getOrCreate('resolution')
      .setValue('2')
      .setLabel(_('Resolution'))
      .setType('number')
      .setDescription(
        _(
          'Resolution at which the blur is rendered. Lower values are faster but less precise.'
        )
      );
    blurProperties
      .getOrCreate('kernelSize')
      .setValue('5')
      .setLabel(_('Kernel size'))
      .setType('number')
      .setDescription(
        _(
          'Number of pixels sampled per pass: 5, 7, 9, 11, 13 or 15. Higher values are smoother but slower. Other values are replaced by 5.'
        )
      );

    const brightnessEffect = extension
      .addEffect('Brightness')
      .setFullName(_('Brightness'))
      .setDescription(_('Make the image darker.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/brightness-pixi-filter.js');
    const brightnessProperties = brightnessEffect.getProperties();
    brightnessProperties
      .getOrCreate('brightness')
      .setValue('0.8')
      .setLabel(_('Brightness'))
      .setType('number')
      .setDescription(_('Between 0 (black) and 1 (unchanged).'));

    const bulgePinchEffect = extension
      .addEffect('BulgePinch')
      .setFullName(_('Bulge Pinch'))
      .setDescription(_('Bulges or pinches the image in a circle.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-bulge-pinch.js')
      .addIncludeFile('Extensions/Effects/bulge-pinch-pixi-filter.js');
    const bulgePinchProperties = bulgePinchEffect.getProperties();
    bulgePinchProperties
      .getOrCreate('centerX')
      .setValue('0')
      .setLabel(_('Center X'))
      .setType('number')
      .setDescription(
        _(
          'Horizontal position of the center of the effect, from 0 (left) to 1 (right). 0.5 is the middle.'
        )
      );
    bulgePinchProperties
      .getOrCreate('centerY')
      .setValue('0')
      .setLabel(_('Center Y'))
      .setType('number')
      .setDescription(
        _(
          'Vertical position of the center of the effect, from 0 (top) to 1 (bottom). 0.5 is the middle.'
        )
      );
    bulgePinchProperties
      .getOrCreate('radius')
      .setValue('100')
      .setLabel(_('Radius'))
      .setType('number')
      .setDescription(_('Radius of the distorted circle, in pixels.'));
    bulgePinchProperties
      .getOrCreate('strength')
      .setValue('1')
      .setLabel(_('Strength'))
      .setType('number')
      .setDescription(
        _('Between -1 (strong pinch) and 1 (strong bulge). 0 changes nothing.')
      );

    const colorMapEffect = extension
      .addEffect('ColorMap')
      .setFullName(_('Color Map'))
      .setDescription(_('Change the color rendered on screen.'))
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/color-map')
      .addIncludeFile('Extensions/Effects/color-map-pixi-filter.js')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-color-map.js');
    const colorMapProperties = colorMapEffect.getProperties();
    colorMapProperties
      .getOrCreate('colorMapTexture')
      .setType('resource')
      .addExtraInfo('image')
      .setLabel(_('Color map texture'))
      .setDescription(
        _(
          'Image giving the replacement of every color. Start from the default color map texture of the wiki and change its colors.'
        )
      );
    colorMapProperties
      .getOrCreate('nearest')
      .setValue('false')
      .setLabel(_('Disable anti-aliasing'))
      .setType('boolean')
      .setDescription(
        _(
          'Pick the nearest color of the color map instead of blending between its colors.'
        )
      );
    colorMapProperties
      .getOrCreate('mix')
      .setValue('100')
      .setLabel(_('Mix'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the effect, in percent: 0 keeps the original colors, 100 fully applies the color map.'
        )
      );

    const colorReplaceEffect = extension
      .addEffect('ColorReplace')
      .setFullName(_('Color Replace'))
      .setDescription(_('Effect replacing a color (or similar) by another.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-color-replace.js')
      .addIncludeFile('Extensions/Effects/color-replace-pixi-filter.js');
    const colorReplaceProperties = colorReplaceEffect.getProperties();
    colorReplaceProperties
      .getOrCreate('originalColor')
      .setValue('252;3;65')
      .setLabel(_('Original color'))
      .setType('color')
      .setDescription(
        _(
          'Color to replace. Close colors are also replaced, depending on the tolerance.'
        )
      );
    colorReplaceProperties
      .getOrCreate('newColor')
      .setValue('255;255;255')
      .setLabel(_('New color'))
      .setType('color')
      .setDescription(_('Color used in place of the original color.'));
    colorReplaceProperties
      .getOrCreate('epsilon')
      .setValue('0.4')
      .setLabel(_('Tolerance'))
      .setType('number')
      .setDescription(
        _(
          'How close a color must be to the original color to be replaced, between 0 (exact match only) and 1.'
        )
      );

    const crtEffect = extension
      .addEffect('CRT')
      .setFullName(_('CRT'))
      .setDescription(_('Apply an effect resembling old CRT monitors.'))
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/crt')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-crt.js')
      .addIncludeFile('Extensions/Effects/crt-pixi-filter.js');
    const crtProperties = crtEffect.getProperties();
    crtProperties
      .getOrCreate('lineWidth')
      .setValue('1')
      .setLabel(_('Line width'))
      .setType('number')
      .setDescription(
        _('Width of the scan lines, between 0 and 5. Use 0 to hide them.')
      );
    crtProperties
      .getOrCreate('lineContrast')
      .setValue('0.25')
      .setLabel(_('Line contrast'))
      .setType('number')
      .setDescription(
        _(
          'Contrast between the scan lines and the image, between 0 (invisible lines) and 1.'
        )
      );
    crtProperties
      .getOrCreate('noise')
      .setValue('0.3')
      .setLabel(_('Noise'))
      .setType('number')
      .setDescription(
        _(
          'Opacity of the grain added on the image, between 0 and 1. Use 0 to disable.'
        )
      );
    crtProperties
      .getOrCreate('curvature')
      .setValue('1')
      .setLabel(_('Curvature'))
      .setType('number')
      .setDescription(
        _(
          'Bends the scan lines as on a curved screen, between 0 and 10. Use 0 for straight lines.'
        )
      );
    crtProperties
      .getOrCreate('verticalLine')
      .setValue('false')
      .setLabel(_('Show vertical lines'))
      .setType('boolean')
      .setDescription(
        _('Draw the scan lines vertically instead of horizontally.')
      );
    crtProperties
      .getOrCreate('noiseSize')
      .setValue('1')
      .setLabel(_('Noise size'))
      .setType('number')
      .setDescription(
        _('Size of the noise grains, in pixels, between 0 and 10.')
      );
    crtProperties
      .getOrCreate('vignetting')
      .setValue('0.3')
      .setLabel(_('Vignetting'))
      .setType('number')
      .setDescription(
        _(
          'Size of the darkened area around the edges, between 0 and 1. Use 0 to disable.'
        )
      );
    crtProperties
      .getOrCreate('vignettingAlpha')
      .setValue('1')
      .setLabel(_('Vignetting alpha'))
      .setType('number')
      .setDescription(_('Opacity of the darkened edges, between 0 and 1.'));
    crtProperties
      .getOrCreate('vignettingBlur')
      .setValue('0.3')
      .setLabel(_('Vignetting blur'))
      .setType('number')
      .setDescription(
        _('Softness of the transition to the darkened edges, between 0 and 1.')
      );
    crtProperties
      .getOrCreate('animationSpeed')
      .setValue('1')
      .setLabel(_('Interlaced lines speed'))
      .setType('number')
      .setDescription(
        _(
          'Scrolling speed of the lines: 1 is the normal speed, 2 is twice as fast. Use 0 to stop them.'
        )
      );
    crtProperties
      .getOrCreate('animationFrequency')
      .setValue('60')
      .setLabel(_('Noise frequency'))
      .setType('number')
      .setDescription(
        _('Number of times per second the noise changes. Use 0 to freeze it.')
      );
    crtProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    const displacementEffect = extension
      .addEffect('Displacement')
      .setFullName(_('Displacement'))
      .setDescription(
        _(
          'Uses the pixel values from the specified texture (called the displacement map) to perform a displacement of an object.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/displacement')
      .addIncludeFile('Extensions/Effects/displacement-pixi-filter.js');
    const displacementProperties = displacementEffect.getProperties();
    displacementProperties
      .getOrCreate('displacementMapTexture')
      .setType('resource')
      .addExtraInfo('image')
      .setLabel(_('Displacement map texture'))
      .setDescription(
        _(
          'Image used to move the pixels: its red values shift them horizontally and its green values vertically.'
        )
      );
    displacementProperties
      .getOrCreate('scaleX')
      .setValue('20')
      .setLabel(_('Scale on X axis'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the horizontal displacement. Higher values move pixels further; use 0 for none.'
        )
      );
    displacementProperties
      .getOrCreate('scaleY')
      .setValue('20')
      .setLabel(_('Scale on Y axis'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the vertical displacement. Higher values move pixels further; use 0 for none.'
        )
      );

    const dotEffect = extension
      .addEffect('Dot')
      .setFullName(_('Dot'))
      .setDescription(
        _(
          'Applies a dotscreen effect making objects appear to be made out of black and white halftone dots like an old printer.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-dot.js')
      .addIncludeFile('Extensions/Effects/dot-pixi-filter.js');
    const dotProperties = dotEffect.getProperties();
    dotProperties
      .getOrCreate('scale')
      .setValue('1')
      .setLabel(_('Scale'))
      .setType('number')
      .setDescription(
        _(
          'Scale of the dot pattern, between 0.3 and 1. Higher values give smaller dots.'
        )
      );
    dotProperties
      .getOrCreate('angle')
      .setValue('5')
      .setLabel(_('Angle'))
      .setType('number')
      .setDescription(
        _('Rotation of the dot pattern, in radians, between 0 and 5.')
      );

    const dropShadowEffect = extension
      .addEffect('DropShadow')
      .setFullName(_('Drop shadow'))
      .setDescription(_('Add a shadow around the rendered image.'))
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/drop-shadow')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-kawase-blur.js')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-drop-shadow.js')
      .addIncludeFile('Extensions/Effects/drop-shadow-pixi-filter.js');
    const dropShadowProperties = dropShadowEffect.getProperties();
    dropShadowProperties
      .getOrCreate('blur')
      .setValue('2')
      .setLabel(_('Blur'))
      .setType('number')
      .setDescription(
        _('Blurring of the edges of the shadow, between 0 (sharp) and 20.')
      );
    dropShadowProperties
      .getOrCreate('quality')
      .setValue('3')
      .setLabel(_('Quality'))
      .setType('number')
      .setDescription(
        _(
          'Number of blur passes, between 1 and 20. Higher values give a smoother shadow but are slower to render.'
        )
      );
    dropShadowProperties
      .getOrCreate('alpha')
      .setValue('1')
      .setLabel(_('Alpha'))
      .setType('number')
      .setDescription(_('Opacity of the shadow, between 0 and 1.'));
    dropShadowProperties
      .getOrCreate('distance')
      .setValue('1')
      .setLabel(_('Distance'))
      .setType('number')
      .setDescription(
        _(
          'Distance between the image and its shadow, in pixels, between 0 and 50.'
        )
      );
    dropShadowProperties
      .getOrCreate('rotation')
      .setValue('0')
      .setLabel(_('Rotation'))
      .setType('number')
      .setDescription(
        _(
          'Direction in which the shadow is cast, in degrees between 0 and 360. 0 is to the right, 90 is downwards.'
        )
      );
    dropShadowProperties
      .getOrCreate('color')
      .setValue('255;255;255')
      .setLabel(_('Color of the shadow'))
      .setType('color');
    dropShadowProperties
      .getOrCreate('shadowOnly')
      .setValue('false')
      .setLabel(_('Shadow only'))
      .setType('boolean')
      .setDescription(_('Hide the image and only show its shadow.'));
    dropShadowProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    const glitchEffect = extension
      .addEffect('Glitch')
      .setFullName(_('Glitch'))
      .setDescription(_('Applies a glitch effect to an object.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-glitch.js')
      .addIncludeFile('Extensions/Effects/glitch-pixi-filter.js');
    const glitchProperties = glitchEffect.getProperties();
    glitchProperties
      .getOrCreate('slices')
      .setValue('5')
      .setLabel(_('Slices'))
      .setType('number')
      .setDescription(_('Number of slices the image is cut into, 2 at least.'));
    glitchProperties
      .getOrCreate('offset')
      .setValue('100')
      .setLabel(_('Offset'))
      .setType('number')
      .setDescription(
        _(
          'Maximum distance slices are shifted, in pixels, between -400 and 400.'
        )
      );
    glitchProperties
      .getOrCreate('direction')
      .setValue('0')
      .setLabel(_('Direction'))
      .setType('number')
      .setDescription(
        _(
          'Angle along which slices are shifted, in degrees between -180 and 180. 0 shifts them horizontally.'
        )
      );
    glitchProperties
      .getOrCreate('fillMode')
      .setValue('0')
      .setLabel(_('Fill mode'))
      .setType('number')
      .setDescription(
        _(
          'What fills the gaps left by shifted slices: 0 transparent, 1 original image, 2 loop, 3 clamp, 4 mirror.'
        )
      );
    glitchProperties
      .getOrCreate('average')
      .setValue('false')
      .setLabel(_('Average'))
      .setType('boolean')
      .setDescription(
        _(
          'Give slices roughly the same height instead of fully random heights.'
        )
      );
    glitchProperties
      .getOrCreate('minSize')
      .setValue('8')
      .setLabel(_('Minimum size'))
      .setType('number')
      .setDescription(
        _('Smallest height a slice can have, relative to the sample size.')
      );
    glitchProperties
      .getOrCreate('sampleSize')
      .setValue('512')
      .setLabel(_('Sample size'))
      .setType('number')
      .setDescription(_('The resolution of the displacement image'));
    glitchProperties
      .getOrCreate('animationFrequency')
      .setValue('60')
      .setLabel(_('Animation frequency'))
      .setType('number')
      .setDescription(
        _(
          'Number of times per second the color offsets change. Use 0 to freeze them.'
        )
      );
    glitchProperties
      .getOrCreate('redX')
      .setValue('2')
      .setLabel(_('Red X offset'))
      .setType('number')
      .setDescription(
        _('Horizontal shift of the red color, in pixels, between -50 and 50.')
      );
    glitchProperties
      .getOrCreate('redY')
      .setValue('2')
      .setLabel(_('Red Y offset'))
      .setType('number')
      .setDescription(
        _('Vertical shift of the red color, in pixels, between -50 and 50.')
      );
    glitchProperties
      .getOrCreate('greenX')
      .setValue('10')
      .setLabel(_('Green X offset'))
      .setType('number')
      .setDescription(
        _('Horizontal shift of the green color, in pixels, between -50 and 50.')
      );
    glitchProperties
      .getOrCreate('greenY')
      .setValue('-4')
      .setLabel(_('Green Y offset'))
      .setType('number')
      .setDescription(
        _('Vertical shift of the green color, in pixels, between -50 and 50.')
      );
    glitchProperties
      .getOrCreate('blueX')
      .setValue('10')
      .setLabel(_('Blue X offset'))
      .setType('number')
      .setDescription(
        _('Horizontal shift of the blue color, in pixels, between -50 and 50.')
      );
    glitchProperties
      .getOrCreate('blueY')
      .setValue('-4')
      .setLabel(_('Blue Y offset'))
      .setType('number')
      .setDescription(
        _('Vertical shift of the blue color, in pixels, between -50 and 50.')
      );

    const glowEffect = extension
      .addEffect('Glow')
      .setFullName(_('Glow'))
      .setDescription(_('Add a glow effect around the rendered image.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-glow.js')
      .addIncludeFile('Extensions/Effects/glow-pixi-filter.js');
    const glowProperties = glowEffect.getProperties();
    glowProperties
      .getOrCreate('innerStrength')
      .setValue('1')
      .setLabel(_('Inner strength'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the glow drawn inside the image, between 0 and 20. Use 0 to disable.'
        )
      );
    glowProperties
      .getOrCreate('outerStrength')
      .setValue('2')
      .setLabel(_('Outer strength'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the glow drawn around the image, between 0 and 20. Use 0 to disable.'
        )
      );
    glowProperties
      .getOrCreate('distance')
      .setValue('15')
      .setLabel(_('Distance (between 10 and 20)'))
      .setType('number');
    glowProperties
      .getOrCreate('color')
      .setValue('255;255;255')
      .setLabel(_('Color'))
      .setType('color');

    const godrayEffect = extension
      .addEffect('Godray')
      .setFullName(_('Godray'))
      .setDescription(_('Apply and animate atmospheric light rays.'))
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/god-rays')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-godray.js')
      .addIncludeFile('Extensions/Effects/godray-pixi-filter.js');
    const godrayProperties = godrayEffect.getProperties();
    godrayProperties
      .getOrCreate('parallel')
      .setValue('true')
      .setLabel(_('Parallel rays'))
      .setType('boolean')
      .setDescription(
        _(
          'Draw parallel rays following the angle. When disabled, rays spread from a single point.'
        )
      );
    godrayProperties
      .getOrCreate('animationSpeed')
      .setValue('1')
      .setLabel(_('Animation speed'))
      .setType('number')
      .setDescription(
        _(
          'Speed at which the rays move: 1 is the normal speed, 2 is twice as fast. Use 0 to freeze them.'
        )
      );
    godrayProperties
      .getOrCreate('lacunarity')
      .setValue('2.75')
      .setLabel(_('Lacunarity'))
      .setType('number')
      .setDescription(
        _(
          'Density of the rays, between 0 and 5. Higher values give thinner, more numerous rays.'
        )
      );
    godrayProperties
      .getOrCreate('angle')
      .setValue('30')
      .setLabel(_('Angle'))
      .setType('number')
      .setDescription(
        _(
          'Angle of the rays, in degrees between -60 and 60. Only used when the rays are parallel.'
        )
      );
    godrayProperties
      .getOrCreate('gain')
      .setValue('0.6')
      .setLabel(_('Gain'))
      .setType('number')
      .setDescription(
        _(
          'How much the thinner rays stand out, between 0 and 1. Higher values give more contrasted rays.'
        )
      );
    godrayProperties
      .getOrCreate('light')
      .setValue('30')
      .setLabel(_('Light (between 0 and 60)'))
      .setType('number');
    godrayProperties
      .getOrCreate('x')
      .setValue('100')
      .setLabel(_('Center X (between 100 and 1000)'))
      .setType('number');
    godrayProperties
      .getOrCreate('y')
      .setValue('100')
      .setLabel(_('Center Y (between -1000 and 100)'))
      .setType('number');
    godrayProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    const hslAdjustmentEffect = extension
      .addEffect('HslAdjustment')
      .setFullName(_('HSL Adjustment'))
      .setDescription(_('Adjust hue, saturation and lightness.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile(
        'Extensions/Effects/pixi-filters/filter-hsl-adjustment.js'
      )
      .addIncludeFile('Extensions/Effects/hsl-adjustment-pixi-filter.js');
    const hslAdjustmentProperties = hslAdjustmentEffect.getProperties();
    hslAdjustmentProperties
      .getOrCreate('hue')
      .setValue('0')
      .setLabel(_('Hue'))
      .setType('number')
      .setDescription(
        _(
          'Shifts all colors around the color wheel, in degrees between -180 and 180. 0 changes nothing.'
        )
      );
    hslAdjustmentProperties
      .getOrCreate('saturation')
      .setValue('0')
      .setLabel(_('Saturation'))
      .setType('number')
      .setDescription(
        _('Between -1 (grayscale) and 1 (most vivid). 0 changes nothing.')
      );
    hslAdjustmentProperties
      .getOrCreate('lightness')
      .setValue('0')
      .setLabel(_('Lightness'))
      .setType('number')
      .setDescription(
        _('Between -1 (black) and 1 (white). 0 changes nothing.')
      );
    hslAdjustmentProperties
      .getOrCreate('colorize')
      .setValue('false')
      .setLabel(_('Colorize from the grayscale image'))
      .setType('boolean')
      .setDescription(
        _(
          'Tint the whole image with the single color given by the hue, instead of shifting each color.'
        )
      );
    hslAdjustmentProperties
      .getOrCreate('alpha')
      .setValue('1')
      .setLabel(_('Alpha'))
      .setType('number')
      .setDescription(
        _('Strength of the effect, between 0 (original colors) and 1.')
      );

    const kawaseBlurEffect = extension
      .addEffect('KawaseBlur')
      .setFullName(_('Blur (Kawase, fast)'))
      .setDescription(
        _(
          'Blur the rendered image, with much better performance than Gaussian blur.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/kawase-blur')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-kawase-blur.js')
      .addIncludeFile('Extensions/Effects/kawase-blur-pixi-filter.js');
    const kawaseBlurProperties = kawaseBlurEffect.getProperties();
    kawaseBlurProperties
      .getOrCreate('pixelizeX')
      .setValue('1')
      .setLabel(_('Pixelize X'))
      .setType('number')
      .setDescription(
        _(
          'Stretches the blur horizontally, between 0 and 10. 1 is the normal blur, 0 gives no horizontal blur.'
        )
      );
    kawaseBlurProperties
      .getOrCreate('pixelizeY')
      .setValue('1')
      .setLabel(_('Pixelize Y'))
      .setType('number')
      .setDescription(
        _(
          'Stretches the blur vertically, between 0 and 10. 1 is the normal blur, 0 gives no vertical blur.'
        )
      );
    kawaseBlurProperties
      .getOrCreate('blur')
      .setValue('0.5')
      .setLabel(_('Blur'))
      .setType('number')
      .setDescription(_('Strength of the blur, between 0 and 20.'));
    kawaseBlurProperties
      .getOrCreate('quality')
      .setValue('3')
      .setLabel(_('Quality'))
      .setType('number')
      .setDescription(
        _(
          'Number of blur passes, between 1 and 20. Higher values give a smoother blur but are slower to render.'
        )
      );
    kawaseBlurProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(_('Padding for the visual effect area'));

    const lightNightEffect = extension
      .addEffect('LightNight')
      .setFullName(_('Light Night'))
      .setDescription(_('Alter the colors to simulate night.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/light-night-pixi-filter.js');
    const lightNightProperties = lightNightEffect.getProperties();
    lightNightProperties
      .getOrCreate('opacity')
      .setValue('1')
      .setLabel(_('Opacity'))
      .setType('number')
      .setDescription(
        _('Strength of the effect, between 0 (original colors) and 1.')
      );

    const motionBlurEffect = extension
      .addEffect('MotionBlur')
      .setFullName(_('Motion Blur'))
      .setDescription(_('Blur the rendered image to give a feeling of speed.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-motion-blur.js')
      .addIncludeFile('Extensions/Effects/motion-blur-pixi-filter.js');
    const motionBlurProperties = motionBlurEffect.getProperties();
    motionBlurProperties
      .getOrCreate('velocityX')
      .setValue('0')
      .setLabel(_('Velocity on X axis'))
      .setType('number')
      .setDescription(
        _(
          'Length of the blur on the X axis, in pixels. When both velocities are 0, nothing is blurred.'
        )
      );
    motionBlurProperties
      .getOrCreate('velocityY')
      .setValue('0')
      .setLabel(_('Velocity on Y axis'))
      .setType('number')
      .setDescription(
        _(
          'Length of the blur on the Y axis, in pixels. When both velocities are 0, nothing is blurred.'
        )
      );
    motionBlurProperties
      .getOrCreate('kernelSize')
      .setValue('5')
      .setLabel(_('Kernel size'))
      .setType('number')
      .setDescription(
        _(
          'Number of samples of the blur: an odd number between 3 and 25. Higher values are smoother but slower.'
        )
      );
    motionBlurProperties
      .getOrCreate('offset')
      .setValue('0')
      .setLabel(_('Offset'))
      .setType('number')
      .setDescription(
        _(
          'Shifts the blur along the velocity, in pixels. 0 keeps it centered on the image.'
        )
      );

    const nightEffect = extension
      .addEffect('Night')
      .setFullName(_('Dark Night'))
      .setDescription(_('Alter the colors to simulate a dark night.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/night-pixi-filter.js');
    const nightProperties = nightEffect.getProperties();
    nightProperties
      .getOrCreate('intensity')
      .setValue('0.5')
      .setLabel(_('Intensity'))
      .setType('number')
      .setDescription(
        _('Brightness of the night colors, between 0 (black) and 1.')
      );
    nightProperties
      .getOrCreate('opacity')
      .setValue('0.5')
      .setLabel(_('Opacity'))
      .setType('number')
      .setDescription(
        _('Strength of the effect, between 0 (original colors) and 1.')
      );

    const noiseEffect = extension
      .addEffect('Noise')
      .setFullName(_('Noise'))
      .setDescription(_('Add some noise on the rendered image.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/noise-pixi-filter.js');
    const noiseProperties = noiseEffect.getProperties();
    noiseProperties
      .getOrCreate('noise')
      .setValue('0.5')
      .setLabel(_('Noise intensity'))
      .setType('number')
      .setDescription(
        _('Amount of grain added to the image, between 0 (none) and 1.')
      );

    const oldFilmEffect = extension
      .addEffect('OldFilm')
      .setFullName(_('Old Film'))
      .setDescription(_('Add a Old film effect around the rendered image.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-old-film.js')
      .addIncludeFile('Extensions/Effects/old-film-pixi-filter.js');
    const oldFilmProperties = oldFilmEffect.getProperties();
    oldFilmProperties
      .getOrCreate('sepia')
      .setValue('0.3')
      .setLabel(_('Sepia'))
      .setType('number')
      .setDescription(
        _(
          'Between 0 and 1: 0 keeps the original colors, small values give a gray image, 1 a fully sepia image.'
        )
      );
    oldFilmProperties
      .getOrCreate('noise')
      .setValue('0.3')
      .setLabel(_('Noise'))
      .setType('number')
      .setDescription(
        _(
          'Opacity of the grain added on the image, between 0 and 1. Use 0 to disable.'
        )
      );
    oldFilmProperties
      .getOrCreate('noiseSize')
      .setValue('1')
      .setLabel(_('Noise size'))
      .setType('number')
      .setDescription(
        _('Size of the noise grains, in pixels, between 0 and 10.')
      );
    oldFilmProperties
      .getOrCreate('scratch')
      .setValue('0.5')
      .setLabel(_('Scratch'))
      .setType('number')
      .setDescription(
        _(
          'Brightness of the scratches, between -1 (dark) and 1 (bright). Use 0 to hide them.'
        )
      );
    oldFilmProperties
      .getOrCreate('scratchDensity')
      .setValue('0.3')
      .setLabel(_('Scratch density'))
      .setType('number')
      .setDescription(
        _(
          'How often scratches appear and how many there are, between 0 (never) and 1.'
        )
      );
    oldFilmProperties
      .getOrCreate('scratchWidth')
      .setValue('1.0')
      .setLabel(_('Scratch width'))
      .setType('number')
      .setDescription(
        _('Width of the scratches, in pixels, between 1 and 20.')
      );
    oldFilmProperties
      .getOrCreate('vignetting')
      .setValue('0.3')
      .setLabel(_('Vignetting'))
      .setType('number')
      .setDescription(
        _(
          'Size of the darkened area around the edges, between 0 and 1. Use 0 to disable.'
        )
      );
    oldFilmProperties
      .getOrCreate('vignettingAlpha')
      .setValue('1.0')
      .setLabel(_('Vignetting alpha'))
      .setType('number')
      .setDescription(_('Opacity of the darkened edges, between 0 and 1.'));
    oldFilmProperties
      .getOrCreate('vignettingBlur')
      .setValue('0.3')
      .setLabel(_('Vignetting blur'))
      .setType('number')
      .setDescription(
        _('Softness of the transition to the darkened edges, between 0 and 1.')
      );
    oldFilmProperties
      .getOrCreate('animationFrequency')
      .setValue('60')
      .setLabel(_('Animation frequency'))
      .setType('number')
      .setDescription(
        _(
          'Number of times per second the noise and scratches change. Use 0 to freeze them.'
        )
      );

    const outlineEffect = extension
      .addEffect('Outline')
      .setFullName(_('Outline'))
      .setDescription(_('Draws an outline around the rendered image.'))
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/outline')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-outline.js')
      .addIncludeFile('Extensions/Effects/outline-pixi-filter.js');
    const outlineProperties = outlineEffect.getProperties();
    outlineProperties
      .getOrCreate('thickness')
      .setValue('2')
      .setLabel(_('Thickness'))
      .setType('number')
      .setDescription(_('Width of the outline, in pixels, between 0 and 20.'));
    outlineProperties
      .getOrCreate('color')
      .setValue('255;255;255')
      .setLabel(_('Color of the outline'))
      .setType('color');
    outlineProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    const pixelateEffect = extension
      .addEffect('Pixelate')
      .setFullName(_('Pixelate'))
      .setDescription(
        _("Applies a pixelate effect, making display objects appear 'blocky'.")
      )
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/pixelate')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-pixelate.js')
      .addIncludeFile('Extensions/Effects/pixelate-pixi-filter.js');
    const pixelateProperties = pixelateEffect.getProperties();
    pixelateProperties
      .getOrCreate('size')
      .setValue('10')
      .setLabel(_('Size'))
      .setType('number')
      .setDescription(
        _('Size of each block of the pixelated image, in pixels.')
      );

    const radialBlurEffect = extension
      .addEffect('RadialBlur')
      .setFullName(_('Radial Blur'))
      .setDescription(_('Applies a Motion blur to an object.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-radial-blur.js')
      .addIncludeFile('Extensions/Effects/radial-blur-pixi-filter.js')
      .markAsNotWorkingForObjects(); // See https://github.com/pixijs/filters/issues/304
    const radialBlurProperties = radialBlurEffect.getProperties();
    radialBlurProperties
      .getOrCreate('radius')
      .setValue('-1')
      .setLabel(_('Radius'))
      .setType('number')
      .setDescription(
        _(
          'Distance from the center, in pixels, up to which the image is blurred. Use -1 for no limit.'
        )
      );
    radialBlurProperties
      .getOrCreate('angle')
      .setValue('0')
      .setLabel(_('Angle'))
      .setType('number')
      .setDescription(
        _(
          'Angle over which the image is blurred around the center, in degrees between -180 and 180. Use 0 to disable.'
        )
      );
    radialBlurProperties
      .getOrCreate('kernelSize')
      .setValue('5')
      .setLabel(_('Kernel size'))
      .setType('number')
      .setDescription(
        _(
          'Number of samples of the blur: an odd number between 3 and 25. Higher values are smoother but slower.'
        )
      );
    radialBlurProperties
      .getOrCreate('centerX')
      .setValue('0.5')
      .setLabel(_('Center X'))
      .setType('number')
      .setDescription(
        _(
          'Horizontal position of the center of the effect, from 0 (left) to 1 (right). 0.5 is the middle.'
        )
      );
    radialBlurProperties
      .getOrCreate('centerY')
      .setValue('0.5')
      .setLabel(_('Center Y'))
      .setType('number')
      .setDescription(
        _(
          'Vertical position of the center of the effect, from 0 (top) to 1 (bottom). 0.5 is the middle.'
        )
      );
    radialBlurProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    const reflectionEffect = extension
      .addEffect('Reflection')
      .setFullName(_('Reflection'))
      .setDescription(
        _(
          'Applies a reflection effect to simulate the reflection on water with waves.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-reflection.js')
      .addIncludeFile('Extensions/Effects/reflection-pixi-filter.js');
    const reflectionProperties = reflectionEffect.getProperties();
    reflectionProperties
      .getOrCreate('mirror')
      .setValue('true')
      .setLabel(_('Reflect the image on the waves'))
      .setType('boolean')
      .setDescription(
        _(
          'When disabled, the waves are applied to the bottom of the image itself instead of a mirrored copy of the top.'
        )
      );
    reflectionProperties
      .getOrCreate('boundary')
      .setValue('0.5')
      .setLabel(_('Vertical position of the reflection point'))
      .setType('number')
      .setDescription(
        _(
          'Position of the line under which the image is reflected, from 0 (top) to 1 (bottom). 0.5 is the middle.'
        )
      );
    reflectionProperties
      .getOrCreate('amplitudeStart')
      .setValue('0')
      .setLabel(_('Amplitude start'))
      .setType('number')
      .setDescription(
        _(
          'Horizontal size of the waves just under the reflection line, in pixels.'
        )
      );
    reflectionProperties
      .getOrCreate('amplitudeEnding')
      .setValue('20')
      .setLabel(_('Amplitude ending'))
      .setType('number')
      .setDescription(
        _('Horizontal size of the waves at the bottom of the image, in pixels.')
      );
    reflectionProperties
      .getOrCreate('waveLengthStart')
      .setValue('30')
      .setLabel(_('Wave length start'))
      .setType('number')
      .setDescription(
        _(
          'Vertical distance between two waves just under the reflection line, in pixels.'
        )
      );
    reflectionProperties
      .getOrCreate('waveLengthEnding')
      .setValue('100')
      .setLabel(_('Wave length ending'))
      .setType('number')
      .setDescription(
        _(
          'Vertical distance between two waves at the bottom of the image, in pixels.'
        )
      );
    reflectionProperties
      .getOrCreate('alphaStart')
      .setValue('1')
      .setLabel(_('Alpha start'))
      .setType('number')
      .setDescription(
        _(
          'Opacity of the reflection just under the reflection line, between 0 and 1.'
        )
      );
    reflectionProperties
      .getOrCreate('alphaEnding')
      .setValue('1')
      .setLabel(_('Alpha ending'))
      .setType('number')
      .setDescription(
        _(
          'Opacity of the reflection at the bottom of the image, between 0 and 1.'
        )
      );
    reflectionProperties
      .getOrCreate('animationSpeed')
      .setValue('1')
      .setLabel(_('Animation speed'))
      .setType('number')
      .setDescription(
        _(
          'Speed of the waves: 1 is the normal speed, 2 is twice as fast. Use 0 to freeze them.'
        )
      );

    const rgbSplitEffect = extension
      .addEffect('RGBSplit')
      .setFullName(_('RGB split (chromatic aberration)'))
      .setDescription(
        _('Applies a RGB split effect also known as chromatic aberration.')
      )
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/rgb-split')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-rgb-split.js')
      .addIncludeFile('Extensions/Effects/rgb-split-pixi-filter.js');
    const rgbSplitProperties = rgbSplitEffect.getProperties();
    rgbSplitProperties
      .getOrCreate('redX')
      .setValue('-10')
      .setLabel(_('Red X offset'))
      .setType('number')
      .setDescription(
        _('Horizontal shift of the red color, in pixels, between -20 and 20.')
      );
    rgbSplitProperties
      .getOrCreate('redY')
      .setValue('1')
      .setLabel(_('Red Y offset'))
      .setType('number')
      .setDescription(
        _('Vertical shift of the red color, in pixels, between -20 and 20.')
      );
    rgbSplitProperties
      .getOrCreate('greenX')
      .setValue('0')
      .setLabel(_('Green X offset'))
      .setType('number')
      .setDescription(
        _('Horizontal shift of the green color, in pixels, between -20 and 20.')
      );
    rgbSplitProperties
      .getOrCreate('greenY')
      .setValue('0')
      .setLabel(_('Green Y offset'))
      .setType('number')
      .setDescription(
        _('Vertical shift of the green color, in pixels, between -20 and 20.')
      );
    rgbSplitProperties
      .getOrCreate('blueX')
      .setValue('0')
      .setLabel(_('Blue X offset'))
      .setType('number')
      .setDescription(
        _('Horizontal shift of the blue color, in pixels, between -20 and 20.')
      );
    rgbSplitProperties
      .getOrCreate('blueY')
      .setValue('10')
      .setLabel(_('Blue Y offset'))
      .setType('number')
      .setDescription(
        _('Vertical shift of the blue color, in pixels, between -20 and 20.')
      );

    const sepiaEffect = extension
      .addEffect('Sepia')
      .setFullName(_('Sepia'))
      .setDescription(_('Alter the colors to sepia.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/sepia-pixi-filter.js');
    const sepiaProperties = sepiaEffect.getProperties();
    sepiaProperties
      .getOrCreate('opacity')
      .setValue('1')
      .setLabel(_('Opacity'))
      .setType('number')
      .setDescription(
        _(
          'Strength of the effect, between 0 (original colors) and 1 (fully sepia).'
        )
      );

    const shockwaveEffect = extension
      .addEffect('Shockwave')
      .setFullName(_('Shockwave'))
      .setDescription(
        _('Deform the image the way a drop deforms a water surface.')
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-shockwave.js')
      .addIncludeFile('Extensions/Effects/shockwave-pixi-filter.js');
    const shockwaveEffectProperties = shockwaveEffect.getProperties();
    shockwaveEffectProperties
      .getOrCreate('time')
      .setValue('0')
      .setLabel(_('Elapsed time'))
      .setType('number')
      .setDescription(
        _(
          'Time since the wave started, in seconds. It increases by itself; set it back to 0 to play the wave again.'
        )
      );
    shockwaveEffectProperties
      .getOrCreate('speed')
      .setValue('500')
      .setLabel(_('Spreading speed'))
      .setType('number')
      .setDescription(
        _(
          'Speed at which the wave grows, in pixels per second. With 0, the elapsed time no longer increases by itself.'
        )
      );
    shockwaveEffectProperties
      .getOrCreate('amplitude')
      .setValue('50')
      .setLabel(_('Amplitude'))
      .setType('number')
      .setDescription(
        _('Strength of the distortion made by the wave, in pixels.')
      );
    shockwaveEffectProperties
      .getOrCreate('wavelength')
      .setValue('200')
      .setLabel(_('Wavelength'))
      .setType('number')
      .setDescription(_('Thickness of the ring of the wave, in pixels.'));
    shockwaveEffectProperties
      .getOrCreate('brightness')
      .setValue('1')
      .setLabel(_('Brightness'))
      .setType('number')
      .setDescription(
        _(
          'Brightness of the wave: 1 keeps the colors of the image, higher values make the wave lighter.'
        )
      );
    shockwaveEffectProperties
      .getOrCreate('radius')
      .setValue('0')
      .setLabel(_('Maximum radius'))
      .setType('number')
      .setDescription(
        _(
          'Distance from the origin, in pixels, at which the wave has faded out. Use 0 for no limit.'
        )
      );
    shockwaveEffectProperties
      .getOrCreate('centerX')
      .setValue('0.5')
      .setLabel(_('Center on X axis'))
      .setType('number')
      .setDescription(
        _(
          'Horizontal position of the origin of the wave, from 0 (left) to 1 (right).'
        )
      );
    shockwaveEffectProperties
      .getOrCreate('centerY')
      .setValue('0.5')
      .setLabel(_('Center on Y axis'))
      .setType('number')
      .setDescription(
        _(
          'Vertical position of the origin of the wave, from 0 (top) to 1 (bottom).'
        )
      );

    const tiltShiftEffect = extension
      .addEffect('TiltShift')
      .setFullName(_('Tilt shift'))
      .setDescription(_('Render a tilt-shift-like camera effect.'))
      .markAsOnlyWorkingFor2D()
      .setHelpPath('/all-features/effects/tilt-split')
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-tilt-shift.js')
      .addIncludeFile('Extensions/Effects/tilt-shift-pixi-filter.js');
    const tiltShiftProperties = tiltShiftEffect.getProperties();
    tiltShiftProperties
      .getOrCreate('blur')
      .setValue('30')
      .setLabel(_('Blur'))
      .setType('number')
      .setDescription(
        _('Strength of the blur far from the sharp line, between 0 and 200.')
      );
    tiltShiftProperties
      .getOrCreate('gradientBlur')
      .setValue('1000')
      .setLabel(_('Gradient blur'))
      .setType('number')
      .setDescription(
        _(
          'Distance from the sharp line, in pixels, at which the blur reaches its full strength. Between 0 and 2000.'
        )
      );

    const twistEffect = extension
      .addEffect('Twist')
      .setFullName(_('Twist'))
      .setDescription(
        _(
          'Applies a twist effect making objects appear twisted in the given direction.'
        )
      )
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-twist.js')
      .addIncludeFile('Extensions/Effects/twist-pixi-filter.js')
      .markAsNotWorkingForObjects(); // See https://github.com/pixijs/filters/issues/304
    const twistProperties = twistEffect.getProperties();
    twistProperties
      .getOrCreate('radius')
      .setValue('200')
      .setLabel(_('Radius'))
      .setType('number')
      .setDescription(_('Radius of the twisted circle, in pixels.'));
    twistProperties
      .getOrCreate('angle')
      .setValue('4')
      .setLabel(_('Angle'))
      .setType('number')
      .setDescription(
        _(
          'Amount of rotation at the center of the twist, in radians, between -10 and 10. The sign gives the direction.'
        )
      );
    twistProperties
      .getOrCreate('padding')
      .setValue('20')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );
    twistProperties
      .getOrCreate('offsetX')
      .setValue('0.5')
      .setLabel(_('Center X'))
      .setType('number')
      .setDescription(
        _(
          'Horizontal position of the center of the effect, from 0 (left) to 1 (right). 0.5 is the middle.'
        )
      );
    twistProperties
      .getOrCreate('offsetY')
      .setValue('0.5')
      .setLabel(_('Center Y'))
      .setType('number')
      .setDescription(
        _(
          'Vertical position of the center of the effect, from 0 (top) to 1 (bottom). 0.5 is the middle.'
        )
      );

    const zoomBlurEffect = extension
      .addEffect('ZoomBlur')
      .setFullName(_('Zoom blur'))
      .setDescription(_('Applies a Zoom blur.'))
      .markAsOnlyWorkingFor2D()
      .addIncludeFile('Extensions/Effects/pixi-filters/filter-zoom-blur.js')
      .addIncludeFile('Extensions/Effects/zoom-blur-pixi-filter.js')
      .markAsNotWorkingForObjects(); // See https://github.com/pixijs/filters/issues/304
    const zoomBlurProperties = zoomBlurEffect.getProperties();
    zoomBlurProperties
      .getOrCreate('centerX')
      .setValue('0.5')
      .setLabel(_('Center X'))
      .setType('number')
      .setDescription(
        _(
          'Horizontal position of the center of the effect, from 0 (left) to 1 (right). 0.5 is the middle.'
        )
      );
    zoomBlurProperties
      .getOrCreate('centerY')
      .setValue('0.5')
      .setLabel(_('Center Y'))
      .setType('number')
      .setDescription(
        _(
          'Vertical position of the center of the effect, from 0 (top) to 1 (bottom). 0.5 is the middle.'
        )
      );
    zoomBlurProperties
      .getOrCreate('innerRadius')
      .setValue('200')
      .setLabel(_('Inner radius'))
      .setType('number')
      .setDescription(
        _('Radius of the circle around the center that stays sharp, in pixels.')
      );
    zoomBlurProperties
      .getOrCreate('strength')
      .setValue('0.3')
      .setLabel(_('Strength'))
      .setType('number')
      .setDescription(_('Intensity of the blur, between 0 and 5.'));
    zoomBlurProperties
      .getOrCreate('padding')
      .setValue('0')
      .setLabel(_('Padding'))
      .setType('number')
      .setDescription(
        _(
          'Extra space, in pixels, added around the image so the effect is not cut off at its edges.'
        )
      );

    return extension;
  },
  runExtensionSanityTests: function (gd, extension) {
    return [];
  },
};
