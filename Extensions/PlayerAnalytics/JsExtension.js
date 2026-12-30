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
        'PlayerAnalytics',
        _('Player analytics'),
        _(
          'Know what players do in your game and where they stop playing: mark its steps (menu, levels, race tracks, bosses, shop...) as reached, completed or failed, in any order, and record anything else that happens (car chosen, power-up used, score). The analytics of the game show how many players did each one, what they did next and where they left.'
        ) +
          ' ' +
          _(
            'The scenes of the game, and the numbered external layouts used as levels, are already followed without any action. Nothing is sent in previews.'
          ),
        'Florian Rival',
        'Open source (MIT License)'
      )
      .setShortDescription(
        'Mark levels, tracks, bosses, menu or shop as reached, completed or failed, and record any event (item chosen, score), to know where players stop playing (drop-off, progression funnel).'
      )
      .setExtensionHelpPath('/interface/games-dashboard/game-analytics')
      .setCategory('Players');
    extension
      .addInstructionOrExpressionGroupMetadata(_('Player analytics'))
      .setIcon('JsPlatform/Extensions/player-analytics.svg');

    const noPersonalInformation = _(
      'At most 50 characters. Never put the name, the e-mail or anything else identifying a player.'
    );
    const stepNameDescription =
      _(
        'For example: "Main menu", "Level " + ToString(Level) or "Desert". Use the same name each time for the same step. The name of a scene can be used, to complete or fail it.'
      ) +
      ' ' +
      noPersonalInformation;
    const stepGroupDescription = _(
      'To also count all the steps of a group together. For example "Track" for all the tracks of a racing game, to know how many players started or finished at least one.'
    );
    const eventNameDescription =
      _(
        'For example: "Red car", "Power-up used" or "Score". Use the same name each time for the same thing.'
      ) +
      ' ' +
      noPersonalInformation;
    const eventGroupDescription = _(
      'To also count everything of a group together. For example "Car" for all the cars which can be chosen.'
    );

    extension
      .addAction(
        'MarkStepAsReached',
        _('Mark a step of the game as reached (started)'),
        _(
          'Tell the analytics that the player arrives at a step of the game or starts it, like a menu, a level, a race track or a boss. Steps can be reached in any order. The player is considered to be at this step until another one is reached or the scene changes. Use it again when the player retries the step.'
        ),
        _(
          'Mark the step _PARAM1_ (group: _PARAM2_) as reached by the player (analytics)'
        ),
        '',
        'JsPlatform/Extensions/player-analytics.svg',
        'JsPlatform/Extensions/player-analytics.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('string', _('Name of the step'), '', false)
      .setParameterLongDescription(stepNameDescription)
      .addParameter('string', _('Group (optional)'), '', true)
      .setParameterLongDescription(stepGroupDescription)
      .getCodeExtraInformation()
      .setIncludeFile('Extensions/PlayerAnalytics/PlayerAnalyticsTools.js')
      .setFunctionName('gdjs.evtTools.playerAnalytics.markStepAsReached');

    extension
      .addAction(
        'MarkStepAsCompleted',
        _('Mark a step of the game as completed (finished)'),
        _(
          'Tell the analytics that the player finished a step of the game, like a level won, a race finished, or a menu where something was chosen. A player leaving after it is not considered as stuck there.'
        ),
        _(
          'Mark the step _PARAM1_ (group: _PARAM2_) as completed by the player (analytics)'
        ),
        '',
        'JsPlatform/Extensions/player-analytics.svg',
        'JsPlatform/Extensions/player-analytics.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('string', _('Name of the step'), '', false)
      .setParameterLongDescription(stepNameDescription)
      .addParameter('string', _('Group (optional)'), '', true)
      .setParameterLongDescription(stepGroupDescription)
      .getCodeExtraInformation()
      .setIncludeFile('Extensions/PlayerAnalytics/PlayerAnalyticsTools.js')
      .setFunctionName('gdjs.evtTools.playerAnalytics.markStepAsCompleted');

    extension
      .addAction(
        'MarkStepAsFailed',
        _('Mark a step of the game as failed (lost)'),
        _(
          'Tell the analytics that the player failed at a step of the game, like a level or a race lost. The player can retry it and complete it later.'
        ),
        _(
          'Mark the step _PARAM1_ (group: _PARAM2_) as failed by the player (analytics)'
        ),
        '',
        'JsPlatform/Extensions/player-analytics.svg',
        'JsPlatform/Extensions/player-analytics.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('string', _('Name of the step'), '', false)
      .setParameterLongDescription(stepNameDescription)
      .addParameter('string', _('Group (optional)'), '', true)
      .setParameterLongDescription(stepGroupDescription)
      .getCodeExtraInformation()
      .setIncludeFile('Extensions/PlayerAnalytics/PlayerAnalyticsTools.js')
      .setFunctionName('gdjs.evtTools.playerAnalytics.markStepAsFailed');

    extension
      .addAction(
        'RecordEvent',
        _('Record something that happened'),
        _(
          'Tell the analytics that something happened or was chosen, wherever the player is in the game: a car chosen, a power-up used, an ad watched, a difficulty, a variant of the game being tested... Players can then be compared depending on it.'
        ),
        _('Record that _PARAM1_ (group: _PARAM2_) happened (analytics)'),
        '',
        'JsPlatform/Extensions/player-analytics.svg',
        'JsPlatform/Extensions/player-analytics.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('string', _('What happened'), '', false)
      .setParameterLongDescription(eventNameDescription)
      .addParameter('string', _('Group (optional)'), '', true)
      .setParameterLongDescription(eventGroupDescription)
      .getCodeExtraInformation()
      .setIncludeFile('Extensions/PlayerAnalytics/PlayerAnalyticsTools.js')
      .setFunctionName('gdjs.evtTools.playerAnalytics.recordEvent');

    extension
      .addAction(
        'RecordEventWithValue',
        _('Record a number'),
        _(
          'Tell the analytics a number about the session, like a score, a number of coins or the time of a race. The last number given by a session is kept.'
        ),
        _(
          'Record the number _PARAM2_ for _PARAM1_ (group: _PARAM3_) (analytics)'
        ),
        '',
        'JsPlatform/Extensions/player-analytics.svg',
        'JsPlatform/Extensions/player-analytics.svg'
      )
      .addCodeOnlyParameter('currentScene', '')
      .addParameter('string', _('What happened'), '', false)
      .setParameterLongDescription(eventNameDescription)
      .addParameter('expression', _('Number'), '', false)
      .addParameter('string', _('Group (optional)'), '', true)
      .setParameterLongDescription(eventGroupDescription)
      .getCodeExtraInformation()
      .setIncludeFile('Extensions/PlayerAnalytics/PlayerAnalyticsTools.js')
      .setFunctionName('gdjs.evtTools.playerAnalytics.recordEventWithValue');

    return extension;
  },
  runExtensionSanityTests: function (gd, extension) {
    return [];
  },
};
