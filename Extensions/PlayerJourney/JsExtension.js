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
    const icon = 'JsPlatform/Extensions/player-journey.svg';
    const extension = new gd.PlatformExtension();
    extension
      .setExtensionInformation(
        'PlayerJourney',
        _('Player journey (analytics)'),
        _(
          'Know where players stop playing: mark the steps of your game (levels, bosses, tutorial, shop...) as reached, completed or failed, and see in the analytics of the game how many players reached each one and where they left.'
        ) +
          ' ' +
          _(
            'The scenes of the game, and the numbered external layouts used as levels, are already followed without any action. Nothing is sent in previews.'
          ),
        'Florian Rival',
        'Open source (MIT License)'
      )
      .setShortDescription(
        'Analytics: mark levels, bosses, tutorial or shop as reached, completed or failed, to know where players stop playing (drop-off, progression funnel).'
      )
      .setExtensionHelpPath('/interface/games-dashboard')
      .setCategory('Players');
    extension
      .addInstructionOrExpressionGroupMetadata(_('Player journey (analytics)'))
      .setIcon(icon);

    /**
     * @param {string} actionName
     * @param {string} fullName
     * @param {string} description
     * @param {string} sentence
     * @param {string} functionName
     */
    const addStepAction = (
      actionName,
      fullName,
      description,
      sentence,
      functionName
    ) =>
      extension
        .addAction(actionName, fullName, description, sentence, '', icon, icon)
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Name of the step'), '', false)
        .setParameterLongDescription(
          _(
            'For example: "Level 3", "Level " + ToString(Level), "Boss defeated" or "Shop opened". Use the same name each time for the same step, with at most 50 characters. Never put the name, the e-mail or anything else identifying a player.'
          )
        )
        .getCodeExtraInformation()
        .setIncludeFile('Extensions/PlayerJourney/playerjourneytools.js')
        .setFunctionName(`gdjs.evtTools.playerJourney.${functionName}`);

    addStepAction(
      'MarkStepAsReached',
      _('Mark a step of the game as reached'),
      _(
        'Tell the analytics that the player arrives at a step of the game, like a level, a boss or the shop. The player is considered to be at this step until another step is reached or the scene changes. Use it when the step starts, and again when the player retries it.'
      ),
      _('Mark the step _PARAM1_ as reached by the player (analytics)'),
      'markStepAsReached'
    );
    addStepAction(
      'MarkStepAsCompleted',
      _('Mark a step of the game as completed'),
      _(
        'Tell the analytics that the player succeeded at a step of the game, like a level won or a boss defeated.'
      ),
      _('Mark the step _PARAM1_ as completed by the player (analytics)'),
      'markStepAsCompleted'
    );
    addStepAction(
      'MarkStepAsFailed',
      _('Mark a step of the game as failed'),
      _(
        'Tell the analytics that the player failed at a step of the game, like a level lost. The player can retry it and complete it later.'
      ),
      _('Mark the step _PARAM1_ as failed by the player (analytics)'),
      'markStepAsFailed'
    );

    return extension;
  },
  runExtensionSanityTests: function (gd, extension) {
    return [];
  },
};
