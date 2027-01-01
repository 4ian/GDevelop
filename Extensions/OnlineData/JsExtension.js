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
        'OnlineData',
        _('Online data'),
        _(
          'Cloud saves, items shared between players (levels, drawings, replays...), counters shared by all the players, daily, weekly or monthly challenges and streaks. No server is needed.'
        ) +
          ' ' +
          _(
            'Cloud saves need no action: enable them in the properties of the game, and what is saved with the actions of "Storage" and "Save State" follows the players who are logged in on all their devices. In previews, the data is separated from the one of the published game.'
          ),
        'Florian Rival',
        'Open source (MIT License)'
      )
      .setShortDescription(
        'Cloud saves, items published by players (levels, creations), counters shared by all players, daily/weekly/monthly challenges (seed), streaks.'
      )
      .setExtensionHelpPath('/all-features/online-data')
      .setCategory('Players')
      .setTags(
        'cloud save, online, sync, synchronization, level sharing, user generated content, like, global counter, daily challenge, streak, seed'
      );
    extension
      .addInstructionOrExpressionGroupMetadata(_('Online data'))
      .setIcon('JsPlatform/Extensions/online-data.svg');

    const icon = 'JsPlatform/Extensions/online-data.svg';
    const cloudSavesGroup = _('Cloud saves');
    const sharedItemsGroup = _('Shared items');
    const sharedCountersGroup = _('Shared counters');
    const challengeGroup = _('Challenge');
    const streakGroup = _('Streak');

    /**
     * @template {gd.InstructionMetadata | gd.ExpressionMetadata} T
     * @param {T} metadata
     * @param {string} functionName
     */
    const setFunction = (metadata, functionName) =>
      metadata
        .getCodeExtraInformation()
        .setIncludeFile(
          'Extensions/PlayerAuthentication/playerauthenticationcomponents.js'
        )
        .addIncludeFile(
          'Extensions/PlayerAuthentication/playerauthenticationtools.js'
        )
        .addIncludeFile('Extensions/Leaderboards/sha256.js')
        .addIncludeFile('Extensions/OnlineData/OnlineDataApi.js')
        .addIncludeFile('Extensions/OnlineData/CloudSavesDialog.js')
        .addIncludeFile('Extensions/OnlineData/CloudSaves.js')
        .addIncludeFile('Extensions/OnlineData/OnlineDataTools.js')
        .setFunctionName(functionName);

    /**
     * @param {gd.InstructionMetadata} metadata
     * @param {string} functionName
     */
    const setAsyncFunction = (metadata, functionName) => {
      setFunction(metadata, functionName);
      metadata.getCodeExtraInformation().setAsyncFunctionName(functionName);
    };

    const needsLogin = _('The player must be logged in.');
    const needsAccount = _(
      'The player must be logged in with an account: guests can not do it.'
    );
    const nameDescription = _('At most 50 characters.');
    const collectionDescription =
      _(
        'The kind of items, for example "Levels". Use the same name to publish and to list them.'
      ) +
      ' ' +
      nameDescription;
    const itemIdDescription = _(
      'The identifier given when the item is published, or the "id" of an item of the list.'
    );
    const counterNameDescription = _(
      'The name of a counter created in the online data of the game dashboard. In previews, it is created automatically.'
    );
    const periods = JSON.stringify(['day', 'week', 'month']);
    const periodDescription = _(
      'Periods start at midnight UTC. Weeks start on Monday.'
    );

    // Cloud saves:

    setAsyncFunction(
      extension.addAction(
        'SynchronizeCloudSaves',
        _('Synchronize cloud saves now'),
        _(
          'Send the saves of the device to the cloud, and get the ones of the other devices of the player. This is already done automatically: use it only for a "Synchronize" button or after a very important save.'
        ) +
          ' ' +
          _(
            'Cloud saves must be enabled in the properties of the game, and the player must be logged in.'
          ),
        _('Synchronize the cloud saves now'),
        cloudSavesGroup,
        icon,
        icon
      ),
      'gdjs.onlineData.synchronizeCloudSaves'
    );

    setFunction(
      extension
        .addAction(
          'EnableAutomaticRestart',
          _('Restart the game when a cloud save is loaded'),
          _(
            'Choose if the game restarts at its first scene when the progress of another device replaces the one of this device while playing. This is enabled by default. If you disable it, use the condition "A cloud save was just loaded" to read the storages again: otherwise, the game goes on with the old progress.'
          ),
          _('Restart the game when a cloud save is loaded: _PARAM0_'),
          cloudSavesGroup,
          icon,
          icon
        )
        .addParameter('yesorno', _('Restart automatically'), '', false)
        .setDefaultValue('no')
        .markAsAdvanced(),
      'gdjs.onlineData.enableAutomaticRestart'
    );

    setFunction(
      extension.addCondition(
        'AreCloudSavesSynchronized',
        _('Cloud saves are synchronized'),
        _(
          'Check if everything saved on this device is also in the cloud. It is false when the player is not logged in or is offline.'
        ),
        _('Cloud saves are synchronized'),
        cloudSavesGroup,
        icon,
        icon
      ),
      'gdjs.onlineData.areCloudSavesSynchronized'
    );

    setFunction(
      extension.addCondition(
        'IsCloudSaveJustLoaded',
        _('A cloud save was just loaded'),
        _(
          'Check if the saves of this device were just replaced by the ones of the cloud, for example to display a message or to read the storages again. It is true during one frame, including at the start of the game.'
        ),
        _('A cloud save was just loaded'),
        cloudSavesGroup,
        icon,
        icon
      ),
      'gdjs.onlineData.isCloudSaveJustLoaded'
    );

    setFunction(
      extension.addCondition(
        'HasCloudSavesSynchronizationFailed',
        _('Last synchronization of cloud saves failed'),
        _(
          'Check if the last synchronization failed, for example because the player is offline. Nothing is lost: it is tried again automatically.'
        ),
        _('The last synchronization of the cloud saves failed'),
        cloudSavesGroup,
        icon,
        icon
      ),
      'gdjs.onlineData.hasLastCloudSavesSynchronizationFailed'
    );

    setFunction(
      extension.addCondition(
        'IsCloudSavesLimitReached',
        _('Limit of cloud saves reached'),
        _(
          'Check if a save stays on this device only, because the player has too many saves or too large ones in this game.'
        ),
        _('The limit of cloud saves is reached'),
        cloudSavesGroup,
        icon,
        icon
      ),
      'gdjs.onlineData.isCloudSavesLimitReached'
    );

    // Shared items:

    setAsyncFunction(
      extension
        .addAction(
          'PublishSharedItem',
          _('Publish a shared item'),
          _(
            'Share something made by the player with all the other players, like a level, a drawing, a team or a replay.'
          ) +
            ' ' +
            needsAccount,
          _(
            'Publish _PARAM3_ with the name _PARAM2_ in the collection _PARAM1_ (store the item ID in _PARAM4_)'
          ),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Collection'), '', false)
        .setParameterLongDescription(collectionDescription)
        .addParameter('string', _('Name of the item'), '', false)
        .setParameterLongDescription(
          _('Displayed to the other players.') + ' ' + nameDescription
        )
        .addParameter('variable', _('Variable with the content'), '', false)
        .setParameterLongDescription(
          _(
            'Any variable: a structure or an array can describe a whole level. At most 64 KB without a subscription.'
          )
        )
        .addParameter(
          'variable',
          _('Variable where to store the item ID'),
          '',
          false
        ),
      'gdjs.onlineData.publishSharedItem'
    );

    setAsyncFunction(
      extension
        .addAction(
          'ListSharedItems',
          _('List the shared items'),
          _(
            'Get the items published by the players in a collection, without their content. Use "Load a shared item" to get the content of one of them.'
          ),
          _(
            'List _PARAM3_ items of the collection _PARAM1_ sorted by _PARAM2_ (only the ones of the player: _PARAM4_) in _PARAM5_'
          ),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Collection'), '', false)
        .setParameterLongDescription(collectionDescription)
        .addParameter(
          'stringWithSelector',
          _('Sort by'),
          JSON.stringify(['most-recent', 'most-liked', 'random']),
          false
        )
        .setDefaultValue('"most-recent"')
        .setParameterLongDescription(_('A random list has at most 50 items.'))
        .addParameter('expression', _('Number of items'), '', false)
        .setDefaultValue('20')
        .setParameterLongDescription(_('From 1 to 200.'))
        .addParameter('yesorno', _('Only the items of the player?'), '', false)
        .setDefaultValue('no')
        .addParameter(
          'variable',
          _('Variable where to store the list'),
          '',
          false
        )
        .setParameterLongDescription(
          _(
            'The variable will be an array of structures with the children: "id", "name", "playerId", "playerName", "likesCount", "createdAt" and "updatedAt" (timestamps in milliseconds).'
          )
        ),
      'gdjs.onlineData.listSharedItems'
    );

    setAsyncFunction(
      extension
        .addAction(
          'LoadSharedItem',
          _('Load a shared item'),
          _('Get the content of an item published by a player.'),
          _('Load the shared item _PARAM1_ in _PARAM2_'),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Item ID'), '', false)
        .setParameterLongDescription(itemIdDescription)
        .addParameter(
          'variable',
          _('Variable where to store the content'),
          '',
          false
        ),
      'gdjs.onlineData.loadSharedItem'
    );

    setAsyncFunction(
      extension
        .addAction(
          'UpdateSharedItem',
          _('Update a shared item of the player'),
          _(
            'Replace the content of an item published by the player who is logged in. It is refused if the collection was closed in the game dashboard.'
          ) +
            ' ' +
            needsAccount,
          _(
            'Replace the content of the shared item _PARAM1_ by _PARAM3_ (new name: _PARAM2_)'
          ),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Item ID'), '', false)
        .setParameterLongDescription(itemIdDescription)
        .addParameter('string', _('New name'), '', true)
        .setDefaultValue('""')
        .setParameterLongDescription(
          _('Leave it empty to keep the name.') + ' ' + nameDescription
        )
        .addParameter(
          'variable',
          _('Variable with the new content'),
          '',
          false
        ),
      'gdjs.onlineData.updateSharedItem'
    );

    setAsyncFunction(
      extension
        .addAction(
          'DeleteSharedItem',
          _('Delete a shared item of the player'),
          _('Delete an item published by the player who is logged in.'),
          _('Delete the shared item _PARAM1_'),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Item ID'), '', false)
        .setParameterLongDescription(itemIdDescription),
      'gdjs.onlineData.deleteSharedItem'
    );

    setAsyncFunction(
      extension
        .addAction(
          'LikeSharedItem',
          _('Like a shared item'),
          _('Add the like of the player to an item, only once by player.') +
            ' ' +
            needsAccount,
          _('Like the shared item _PARAM1_'),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Item ID'), '', false)
        .setParameterLongDescription(itemIdDescription),
      'gdjs.onlineData.likeSharedItem'
    );

    setAsyncFunction(
      extension
        .addAction(
          'UnlikeSharedItem',
          _('Remove the like of a shared item'),
          _('Remove the like of the player from an item.') + ' ' + needsLogin,
          _('Remove the like of the player from the shared item _PARAM1_'),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Item ID'), '', false)
        .setParameterLongDescription(itemIdDescription),
      'gdjs.onlineData.unlikeSharedItem'
    );

    setAsyncFunction(
      extension
        .addAction(
          'ReportSharedItem',
          _('Report a shared item'),
          _(
            'Report an inappropriate item, only once by player. It is hidden after 3 reports, and can be reviewed in the game dashboard.'
          ) +
            ' ' +
            needsAccount,
          _('Report the shared item _PARAM1_'),
          sharedItemsGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Item ID'), '', false)
        .setParameterLongDescription(itemIdDescription),
      'gdjs.onlineData.reportSharedItem'
    );

    // Errors:

    setFunction(
      extension.addCondition(
        'HasLastRequestFailed',
        _('Last online data action failed'),
        _(
          'Check if the last finished action about shared items, shared counters or streaks failed. Use it after an action with "Wait for the action to end" enabled.'
        ),
        _('The last online data action failed'),
        '',
        icon,
        icon
      ),
      'gdjs.onlineData.hasLastRequestFailed'
    );

    setFunction(
      extension.addStrExpression(
        'LastErrorCode',
        _('Error of the last online data action'),
        _(
          'Get the reason why the last finished action failed, or an empty text. For any action: "not-logged-in", "login-too-old" (the player must log in again) or "network-error" (the player is offline). When publishing or updating a shared item: "shared-item/login-required" (the player is a guest and must log in with an account), "shared-item/inappropriate-name", "shared-item/too-large", "shared-item/collection-closed", "shared-item/too-many-today", "shared-item/too-many-for-player", "shared-item/too-many-for-game" or "shared-item/too-many-collections". Guests also get "shared-item/login-required" when they like or report an item.'
        ),
        '',
        icon
      ),
      'gdjs.onlineData.getLastRequestErrorCode'
    );

    // Shared counters:

    setFunction(
      extension
        .addAction(
          'AddToSharedCounter',
          _('Add to a shared counter'),
          _(
            'Add an amount to a counter shared by all the players of the game, for example the enemies defeated by the whole community. No login is needed. The additions are sent together every 10 seconds.'
          ),
          _('Add _PARAM2_ to the shared counter _PARAM1_'),
          sharedCountersGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Name of the counter'), '', false)
        .setParameterLongDescription(counterNameDescription)
        .addParameter('expression', _('Amount to add'), '', false)
        .setDefaultValue('1')
        .setParameterLongDescription(
          _(
            'A whole number, at least 1 and at most the maximum chosen for this counter in the game dashboard.'
          )
        ),
      'gdjs.onlineData.addToSharedCounter'
    );

    setAsyncFunction(
      extension
        .addAction(
          'RefreshSharedCounters',
          _('Refresh the shared counters'),
          _(
            'Get the last values of all the shared counters. This is already done every minute when the value of a counter is used: use it only to wait for a value before displaying it.'
          ),
          _('Refresh the shared counters'),
          sharedCountersGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', ''),
      'gdjs.onlineData.refreshSharedCounters'
    );

    setFunction(
      extension
        .addExpression(
          'SharedCounterValue',
          _('Value of a shared counter'),
          _(
            'Get the value of a counter shared by all the players. It is refreshed every minute, and is 0 until it is known.'
          ),
          sharedCountersGroup,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Name of the counter'), '', false)
        .setParameterLongDescription(counterNameDescription),
      'gdjs.onlineData.getSharedCounterValue'
    );

    // Challenge:

    setFunction(
      extension
        .addExpression(
          'ChallengeSeed',
          _('Challenge seed'),
          _(
            'Get a number which is the same for all the players of the game during a day, a week or a month, and then changes. Use it to generate the same level for everybody. It works offline.'
          ),
          challengeGroup,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('stringWithSelector', _('Period'), periods, false)
        .setParameterLongDescription(periodDescription),
      'gdjs.onlineData.getChallengeSeed'
    );

    setFunction(
      extension
        .addStrExpression(
          'ChallengeId',
          _('Challenge identifier'),
          _(
            'Get a text identifying the current day, week or month, like "day-2027-01-31", "week-2027-W04" or "month-2027-01". Store it to know if the player already did the challenge.'
          ),
          challengeGroup,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('stringWithSelector', _('Period'), periods, false)
        .setParameterLongDescription(periodDescription),
      'gdjs.onlineData.getChallengeId'
    );

    setFunction(
      extension
        .addExpression(
          'ChallengeRemainingSeconds',
          _('Seconds before the next challenge'),
          _(
            'Get the time, in seconds, before the next day, week or month: before the next challenge.'
          ),
          challengeGroup,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('stringWithSelector', _('Period'), periods, false)
        .setParameterLongDescription(periodDescription),
      'gdjs.onlineData.getChallengeRemainingSeconds'
    );

    // Streak:

    setAsyncFunction(
      extension
        .addAction(
          'CountStreak',
          _('Count the visit of the player in a streak'),
          _(
            'Count how many days (or weeks, or months) in a row the player did something, like playing or finishing the daily challenge. Doing it several times in the same period counts only once, and missing a period restarts the streak at 1.'
          ) +
            ' ' +
            needsLogin,
          _(
            'Count the visit of the player in the streak _PARAM1_ (by _PARAM2_)'
          ),
          streakGroup,
          icon,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Name of the streak'), '', false)
        .setDefaultValue('"Visits"')
        .setParameterLongDescription(
          _('A game can have several streaks.') + ' ' + nameDescription
        )
        .addParameter('stringWithSelector', _('Period'), periods, false)
        .setDefaultValue('"day"')
        .setParameterLongDescription(periodDescription),
      'gdjs.onlineData.countStreak'
    );

    setFunction(
      extension
        .addExpression(
          'StreakCount',
          _('Current streak'),
          _(
            'Get the number of days (or weeks, or months) in a row of a streak. It is 0 if the player missed a period, is not logged in, or until it is known.'
          ),
          streakGroup,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Name of the streak'), '', false),
      'gdjs.onlineData.getStreakCount'
    );

    setFunction(
      extension
        .addExpression(
          'LongestStreakCount',
          _('Longest streak'),
          _('Get the longest streak ever reached by the player.'),
          streakGroup,
          icon
        )
        .addCodeOnlyParameter('currentScene', '')
        .addParameter('string', _('Name of the streak'), '', false),
      'gdjs.onlineData.getLongestStreakCount'
    );

    return extension;
  },
  runExtensionSanityTests: function (gd, extension) {
    return [];
  },
};
