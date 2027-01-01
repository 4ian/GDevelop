const path = require('path');
const {
  makeFakeAbstractFileSystem,
} = require('../TestUtils/FakeAbstractFileSystem');
const initializeGDevelopJs = require('../../Binaries/embuild/GDevelop.js/libGD.js');
const { makeTestExtensions } = require('../TestUtils/TestExtensions');

describe('libGD.js - GDJS related tests', function () {
  let gd = null;
  beforeAll(async () => {
    gd = await initializeGDevelopJs();
    makeTestExtensions(gd);
  });

  describe('Exporter', () => {
    // Fake files to simulate a file system (see tests below).
    const fakeIndexHtmlContent = `<html>
  <head>
  <style>
    /* GDJS_CUSTOM_STYLE */
  </style>
  <!-- GDJS_CODE_FILES -->
  <body>
    <!-- GDJS_CUSTOM_HTML -->
  </body>
  </head>
</html>`;
    const fakeConfigXmlContent = `
<widget id="GDJS_PACKAGENAME" version="GDJS_PROJECTVERSION">
  <name>GDJS_PROJECTNAME</name>
  <platform name="android">
<!-- GDJS_ICONS_ANDROID -->
  </platform>
  <platform name="ios">
<!-- GDJS_ICONS_IOS -->
<!-- GDJS_IOS_ORIENTATION_LOCK -->
  </platform>
<!-- GDJS_ORIENTATION -->
<!-- GDJS_EXTENSION_CORDOVA_DEPENDENCY -->
</widget>`;
    const fakePackageJsonContent = `
{
  "name": "GDJS_GAME_MANGLED_NAME",
  "displayName": "GDJS_GAME_NAME",
  "version": "GDJS_GAME_VERSION",
  "description": "GDJS_GAME_NAME",
  "author": "GDJS_GAME_AUTHOR"
}`;

    it('properly exports HTML5 files', () => {
      // Create a simple project
      const project = gd.ProjectHelper.createNewGDJSProject();
      project.setName('My great project with spaces and "quotes"!');
      project.setDescription(
        'A nice project\nwith line breaks in the description.'
      );
      project.setVersion('1.2.3');

      // Prepare a fake file system
      var fs = makeFakeAbstractFileSystem(gd, {
        '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
        '/fake-gdjs-root/Runtime/Electron/LICENSE.GDevelop.txt': '',
      });

      // Export and check the content of written files.
      const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
      const exportOptions = new gd.ExportOptions(project, '/fake-export-dir');
      expect(exporter.exportWholePixiProject(exportOptions)).toBe(true);
      exportOptions.delete();
      exporter.delete();

      // Check the index.html contains the include files.
      expect(fs.writeToFile.mock.calls[1][0]).toBe(
        '/fake-export-dir/index.html'
      );
      expect(fs.writeToFile.mock.calls[1][1]).toContain('gd.js');
      expect(fs.writeToFile.mock.calls[1][1]).toContain(
        'affinetransformation.js'
      );
      expect(fs.writeToFile.mock.calls[1][1]).toContain(
        'pixi-renderers/runtimescene-pixi-renderer.js'
      );
      expect(fs.writeToFile.mock.calls[1][1]).toContain('data.js');

      // Check the webmanifest was properly generated.
      expect(fs.writeToFile.mock.calls[2][0]).toBe(
        '/fake-export-dir/manifest.webmanifest'
      );
      expect(() => JSON.parse(fs.writeToFile.mock.calls[2][1])).not.toThrow();
      expect(JSON.parse(fs.writeToFile.mock.calls[2][1])).toEqual({
        name: 'My great project with spaces and "quotes"!',
        short_name: 'My great project with spaces and "quotes"!',
        id: 'com.example.gamename',
        description: 'A nice project\nwith line breaks in the description.',
        orientation: 'landscape',
        start_url: './index.html',
        display: 'standalone',
        background_color: 'black',
        categories: ['games', 'entertainment'],
        icons: [],
      });
    });
    it('includes the files for cloud saves when they are enabled, without any event', () => {
      const exportIndexFile = (areCloudSavesEnabled) => {
        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setCloudSavesEnabled(areCloudSavesEnabled);
        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/fake-gdjs-root/Runtime/Electron/LICENSE.GDevelop.txt': '',
        });
        const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
        const exportOptions = new gd.ExportOptions(project, '/fake-export-dir');
        expect(exporter.exportWholePixiProject(exportOptions)).toBe(true);
        exportOptions.delete();
        exporter.delete();
        project.delete();
        return fs.writeToFile.mock.calls[1][1];
      };

      const indexFile = exportIndexFile(true);
      expect(indexFile).toContain('playerauthenticationtools.js');
      expect(indexFile).toContain('CloudSaves.js');
      expect(exportIndexFile(false)).not.toContain('CloudSaves.js');
    });
    it('properly exports Cordova files', () => {
      // Create a simple project
      const project = gd.ProjectHelper.createNewGDJSProject();
      project.setName(
        'My great project with spaces and "quotes" and (parentheses)!'
      );
      project.setVersion('1.2.3');

      // Prepare a fake file system
      var fs = makeFakeAbstractFileSystem(gd, {
        '/fake-gdjs-root/Runtime/Cordova/www/index.html': fakeIndexHtmlContent,
        '/fake-gdjs-root/Runtime/Cordova/config.xml': fakeConfigXmlContent,
        '/fake-gdjs-root/Runtime/Cordova/package.json': fakePackageJsonContent,
        '/fake-gdjs-root/Runtime/Cordova/www/LICENSE.GDevelop.txt': '',
      });

      // Export and check the content of written files.
      const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
      const exportOptions = new gd.ExportOptions(project, '/fake-export-dir');
      exportOptions.setTarget('cordova');
      expect(exporter.exportWholePixiProject(exportOptions)).toBe(true);
      exportOptions.delete();
      exporter.delete();

      expect(fs.writeToFile).toHaveBeenCalledWith(
        '/fake-export-dir/config.xml',
        `
<widget id="com.example.gamename" version="1.2.3">
  <name>My great project with spaces and &quot;quotes&quot; and parentheses!</name>
  <platform name="android">

  </platform>
  <platform name="ios">

<edit-config file="*-Info.plist" mode="merge" target="UIRequiresFullScreen">
<true/>
</edit-config>
  </platform>
<preference name="Orientation" value="landscape" />

</widget>`
      );
      expect(fs.writeToFile).toHaveBeenCalledWith(
        '/fake-export-dir/package.json',
        `
{
  \"name\": \"my_32great_32project_32with_32spaces_32and_32_34quotes_34_32and_32_40parentheses_41_33\",
  \"displayName\": \"My great project with spaces and \\\"quotes\\\" and (parentheses)!\",
  \"version\": \"1.2.3\",
  \"description\": \"My great project with spaces and \\\"quotes\\\" and (parentheses)!\",
  \"author\": \"\"
}`
      );
    });
    it('does not declare an orientation in Cordova config.xml for the default orientation', () => {
      const project = gd.ProjectHelper.createNewGDJSProject();
      project.setName('My game');
      project.setVersion('1.2.3');
      project.setOrientation('default');

      var fs = makeFakeAbstractFileSystem(gd, {
        '/fake-gdjs-root/Runtime/Cordova/www/index.html': fakeIndexHtmlContent,
        '/fake-gdjs-root/Runtime/Cordova/config.xml': fakeConfigXmlContent,
        '/fake-gdjs-root/Runtime/Cordova/package.json': fakePackageJsonContent,
        '/fake-gdjs-root/Runtime/Cordova/www/LICENSE.GDevelop.txt': '',
      });

      const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
      const exportOptions = new gd.ExportOptions(project, '/fake-export-dir');
      exportOptions.setTarget('cordova');
      expect(exporter.exportWholePixiProject(exportOptions)).toBe(true);
      exportOptions.delete();
      exporter.delete();

      expect(fs.writeToFile).toHaveBeenCalledWith(
        '/fake-export-dir/config.xml',
        `
<widget id="com.example.gamename" version="1.2.3">
  <name>My game</name>
  <platform name="android">

  </platform>
  <platform name="ios">


  </platform>


</widget>`
      );
    });
    it('properly exports Cordova plugins config if required by an extension', () => {
      // Create a project with some content using the AdMob extension.
      const project = gd.ProjectHelper.createNewGDJSProject();
      project.setName('My great project with spaces and "quotes"!');
      project.setVersion('1.2.3');
      project
        .getExtensionProperties()
        .setValue('AdMob', 'AdMobAppIdAndroid', 'my android app id');
      const layout = project.insertNewLayout('Scene', 0);
      const event = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
      const action = new gd.Instruction();
      action.setType('AdMob::ShowInterstitial');
      gd.asStandardEvent(event).getActions().insert(action, 0);

      // Prepare a fake file system
      var fs = makeFakeAbstractFileSystem(gd, {
        '/fake-gdjs-root/Runtime/Cordova/www/index.html': fakeIndexHtmlContent,
        '/fake-gdjs-root/Runtime/Cordova/config.xml': fakeConfigXmlContent,
        '/fake-gdjs-root/Runtime/Cordova/package.json': fakePackageJsonContent,
        '/fake-gdjs-root/Runtime/Cordova/www/LICENSE.GDevelop.txt': '',
      });

      // Export and check the content of written files.
      const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
      const exportOptions = new gd.ExportOptions(project, '/fake-export-dir');
      exportOptions.setTarget('cordova');
      expect(exporter.exportWholePixiProject(exportOptions)).toBe(true);
      exportOptions.delete();
      exporter.delete();

      expect(fs.writeToFile).toHaveBeenCalledWith(
        '/fake-export-dir/config.xml',
        `
<widget id="com.example.gamename" version="1.2.3">
  <name>My great project with spaces and &quot;quotes&quot;!</name>
  <platform name="android">

  </platform>
  <platform name="ios">

<edit-config file="*-Info.plist" mode="merge" target="UIRequiresFullScreen">
<true/>
</edit-config>
  </platform>
<preference name="Orientation" value="landscape" />
<plugin name=\"gdevelop-cordova-admob-plus\" spec=\"0.43.0\">
    <variable name=\"APP_ID_ANDROID\" value=\"my android app id\" />
</plugin>
</widget>`
      );
      expect(fs.writeToFile).toHaveBeenCalledWith(
        '/fake-export-dir/package.json',
        `
{
  \"name\": \"my_32great_32project_32with_32spaces_32and_32_34quotes_34_33\",
  \"displayName\": \"My great project with spaces and \\\"quotes\\\"!\",
  \"version\": \"1.2.3\",
  \"description\": \"My great project with spaces and \\\"quotes\\\"!\",
  \"author\": \"\"
}`
      );
    });

    describe('Extension extra source JS files', () => {
      const addJsResource = (project, name, file) => {
        const resource = new gd.JavaScriptResource();
        resource.setName(name);
        resource.setFile(file);
        project.getResourcesManager().addResource(resource);
        resource.delete();
      };

      const addImageResource = (project, name, file) => {
        const resource = new gd.ImageResource();
        resource.setName(name);
        resource.setFile(file);
        project.getResourcesManager().addResource(resource);
        resource.delete();
      };

      const extractScriptSrcs = (indexHtml) => {
        const srcs = [];
        const regex = /<script src="([^"]+)"/g;
        let match;
        while ((match = regex.exec(indexHtml)) !== null) {
          srcs.push(match[1]);
        }
        return srcs;
      };

      const registerExtensionWithSourceFiles = (
        extensionName,
        sourceFilesSpec
      ) => {
        const eventsExtension = new gd.EventsFunctionsExtension();
        eventsExtension.setName(extensionName);
        for (const { resourceName, includePosition } of sourceFilesSpec) {
          eventsExtension
            .addSourceFile()
            .setResourceName(resourceName)
            .setIncludePosition(includePosition);
        }

        const extension = new gd.PlatformExtension();
        const metadataHelper = new gd.MetadataDeclarationHelper();
        metadataHelper.declareExtension(extension, eventsExtension);
        metadataHelper.delete();
        eventsExtension.delete();

        extension
          .addAction(
            'DoSomething',
            'Do something',
            'Test action',
            'Do something',
            '',
            '',
            ''
          )
          .getCodeExtraInformation()
          .setFunctionName('gdjs.testExt.doSomething');
        gd.JsPlatform.get().addNewExtension(extension);
        extension.delete();
      };

      const addActionUsingExtension = (project, extensionName) => {
        const layout = project.insertNewLayout('Scene', 0);
        const event = layout
          .getEvents()
          .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
        const action = new gd.Instruction();
        action.setType(`${extensionName}::DoSomething`);
        gd.asStandardEvent(event).getActions().insert(action, 0);
        action.delete();
      };

      it('exports and loads first/last source JS files in real-time editor (isInGameEdition) without copying other resources', () => {
        const extName = 'TestSourceFilesInGameEditorExt';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'firstA', includePosition: 'first' },
          { resourceName: 'firstB', includePosition: 'first' },
          { resourceName: 'lastA', includePosition: 'last' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'firstA', 'scripts/firstA.js');
        addJsResource(project, 'firstB', 'scripts/firstB.js');
        addJsResource(project, 'lastA', 'scripts/lastA.js');
        addImageResource(project, 'heroImg', 'assets/hero.png');
        addActionUsingExtension(project, extName);

        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/my-project/scripts/firstA.js': 'window.firstA = 1;',
          '/my-project/scripts/firstB.js': 'window.firstB = 2;',
          '/my-project/scripts/lastA.js': 'window.lastA = 3;',
        });

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
          const previewOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          previewOptions.setIsInGameEdition(true);
          previewOptions.setLayoutName('Scene');
          previewOptions.setShouldGenerateScenesEventsCode(false);

          expect(exporter.exportProjectForPixiPreview(previewOptions)).toBe(
            true
          );

          // Source JS files are copied into extension-source-files/, while images are skipped.
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/scripts/firstA.js',
            '/fake-export-dir/extension-source-files/firstA.js'
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/scripts/firstB.js',
            '/fake-export-dir/extension-source-files/firstB.js'
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/scripts/lastA.js',
            '/fake-export-dir/extension-source-files/lastA.js'
          );
          expect(fs.copyFile).not.toHaveBeenCalledWith(
            '/my-project/assets/hero.png',
            expect.anything()
          );

          const indexHtmlWrite = fs.writeToFile.mock.calls.find(
            ([filePath]) => filePath === '/fake-export-dir/index.html'
          );
          expect(indexHtmlWrite).toBeDefined();
          const scriptSrcs = extractScriptSrcs(indexHtmlWrite[1]);

          // Declaration order is preserved for "first" scripts (before gd.js/runtime),
          // and "last" scripts come after data.js.
          expect(scriptSrcs[0]).toBe('extension-source-files/firstA.js');
          expect(scriptSrcs[1]).toBe('extension-source-files/firstB.js');
          expect(scriptSrcs[scriptSrcs.length - 1]).toBe(
            'extension-source-files/lastA.js'
          );
          expect(scriptSrcs.indexOf('gd.js')).toBeGreaterThan(1);
          expect(scriptSrcs.indexOf('data.js')).toBeLessThan(
            scriptSrcs.indexOf('extension-source-files/lastA.js')
          );

          // runtimeGameOptions.scriptFiles includes extension source files with content hashes.
          const optionsElement = new gd.SerializerElement();
          exporter.serializeRuntimeGameOptions(previewOptions, optionsElement);
          const runtimeGameOptions = JSON.parse(
            gd.Serializer.toJSON(optionsElement)
          );
          optionsElement.delete();

          const scriptFiles = runtimeGameOptions.scriptFiles;
          expect(scriptFiles[0].path).toBe('extension-source-files/firstA.js');
          expect(scriptFiles[0].hash).not.toBe(0);
          expect(scriptFiles[1].path).toBe('extension-source-files/firstB.js');
          expect(scriptFiles[1].hash).not.toBe(0);
          expect(scriptFiles[scriptFiles.length - 1].path).toBe(
            'extension-source-files/lastA.js'
          );
          expect(scriptFiles[scriptFiles.length - 1].hash).not.toBe(0);

          previewOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('avoids filename collisions (same name, case-only, runtime files) and handles cross-OS paths', () => {
        const extName = 'TestSourceFilesCollisionsExt';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'userDataJs', includePosition: 'first' },
          { resourceName: 'userGdJs', includePosition: 'first' },
          { resourceName: 'utilsA', includePosition: 'last' },
          { resourceName: 'utilsB', includePosition: 'last' },
          { resourceName: 'utilsCase', includePosition: 'last' },
          { resourceName: 'winPath', includePosition: 'last' },
          { resourceName: 'specialChars', includePosition: 'last' },
          // Duplicate of userDataJs as "last": "first" wins, no duplicate.
          { resourceName: 'userDataJs', includePosition: 'last' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'userDataJs', 'libs/data.js');
        addJsResource(project, 'userGdJs', 'libs/gd.js');
        addJsResource(project, 'utilsA', 'a/utils.js');
        addJsResource(project, 'utilsB', 'b/utils.js');
        addJsResource(project, 'utilsCase', 'c/Utils.js');
        addJsResource(project, 'winPath', 'win\\nested\\helper.js');
        addJsResource(project, 'specialChars', 'libs/lib #1.js');
        addActionUsingExtension(project, extName);

        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/my-project/libs/data.js': 'window.userData = true;',
          '/my-project/libs/gd.js': 'window.userGd = true;',
          '/my-project/a/utils.js': 'window.u1 = 1;',
          '/my-project/b/utils.js': 'window.u2 = 2;',
          '/my-project/c/Utils.js': 'window.u3 = 3;',
          '/my-project/win/nested/helper.js': 'window.winHelper = true;',
          '/my-project/libs/lib #1.js': 'window.special = true;',
        });

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
          const previewOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          previewOptions.setIsInGameEdition(true);
          previewOptions.setLayoutName('Scene');
          previewOptions.setShouldGenerateScenesEventsCode(false);

          expect(exporter.exportProjectForPixiPreview(previewOptions)).toBe(
            true
          );

          // Runtime collision files go to extension-source-files/, never overwriting root data.js or gd.js.
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/libs/data.js',
            '/fake-export-dir/extension-source-files/data.js'
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/libs/gd.js',
            '/fake-export-dir/extension-source-files/gd.js'
          );
          // Same-name and case-only collisions get distinct lowercase-unique names.
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/a/utils.js',
            '/fake-export-dir/extension-source-files/utils.js'
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/b/utils.js',
            '/fake-export-dir/extension-source-files/utils2.js'
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/c/Utils.js',
            '/fake-export-dir/extension-source-files/Utils3.js'
          );
          // Windows backslashes normalized cleanly.
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/win/nested/helper.js',
            '/fake-export-dir/extension-source-files/helper.js'
          );
          // Special URL chars preserved on disk, percent-encoded in <script src>.
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/libs/lib #1.js',
            '/fake-export-dir/extension-source-files/lib #1.js'
          );

          const indexHtmlWrite = fs.writeToFile.mock.calls.find(
            ([filePath]) => filePath === '/fake-export-dir/index.html'
          );
          const scriptSrcs = extractScriptSrcs(indexHtmlWrite[1]);

          expect(
            scriptSrcs.filter((s) => s === 'extension-source-files/data.js')
          ).toHaveLength(1);
          expect(scriptSrcs[0]).toBe('extension-source-files/data.js');
          expect(scriptSrcs[1]).toBe('extension-source-files/gd.js');
          expect(scriptSrcs).toContain('data.js');
          expect(scriptSrcs).toContain('gd.js');
          expect(scriptSrcs).toContain('extension-source-files/utils.js');
          expect(scriptSrcs).toContain('extension-source-files/utils2.js');
          expect(scriptSrcs).toContain('extension-source-files/Utils3.js');
          expect(scriptSrcs).toContain('extension-source-files/helper.js');
          expect(scriptSrcs).toContain('extension-source-files/lib %231.js');

          previewOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('hot-reloads extension source JS files in real-time editor and updates hash when content changes', () => {
        const extName = 'TestSourceFilesHotReloadExt';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'liveLib', includePosition: 'last' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'liveLib', 'scripts/live.js');
        addActionUsingExtension(project, extName);

        const fakeFiles = {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/my-project/scripts/live.js': 'window.version = 1;',
        };
        const fs = makeFakeAbstractFileSystem(gd, fakeFiles);

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');

          // Simulate a hot-reload in in-game edition: only shouldReloadLibraries is true.
          const hotReloadOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          hotReloadOptions.setIsInGameEdition(true);
          hotReloadOptions.setLayoutName('Scene');
          hotReloadOptions.setShouldClearExportFolder(false);
          hotReloadOptions.setShouldReloadProjectData(false);
          hotReloadOptions.setShouldReloadLibraries(true);
          hotReloadOptions.setShouldGenerateScenesEventsCode(false);

          expect(exporter.exportProjectForPixiPreview(hotReloadOptions)).toBe(
            true
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/scripts/live.js',
            '/fake-export-dir/extension-source-files/live.js'
          );

          const optionsElement1 = new gd.SerializerElement();
          exporter.serializeRuntimeGameOptions(
            hotReloadOptions,
            optionsElement1
          );
          const scriptFiles1 = JSON.parse(
            gd.Serializer.toJSON(optionsElement1)
          ).scriptFiles;
          optionsElement1.delete();
          const liveEntry1 = scriptFiles1.find(
            (s) => s.path === 'extension-source-files/live.js'
          );
          expect(liveEntry1).toBeDefined();

          // Modify the JS file on disk and trigger another hot-reload.
          fakeFiles['/my-project/scripts/live.js'] = 'window.version = 2;';
          expect(exporter.exportProjectForPixiPreview(hotReloadOptions)).toBe(
            true
          );
          const optionsElement2 = new gd.SerializerElement();
          exporter.serializeRuntimeGameOptions(
            hotReloadOptions,
            optionsElement2
          );
          const scriptFiles2 = JSON.parse(
            gd.Serializer.toJSON(optionsElement2)
          ).scriptFiles;
          optionsElement2.delete();
          const liveEntry2 = scriptFiles2.find(
            (s) => s.path === 'extension-source-files/live.js'
          );
          expect(liveEntry2).toBeDefined();
          expect(liveEntry2.hash).not.toBe(liveEntry1.hash);

          hotReloadOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('exports source files of unused EventsBasedObject extensions in real-time editor', () => {
        const extName = 'UnusedEboWithSourceFilesExt';
        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        project.insertNewLayout('Scene', 0);
        addJsResource(project, 'eboLib', 'scripts/eboLib.js');

        const eventsExtension = project.insertNewEventsFunctionsExtension(
          extName,
          0
        );
        eventsExtension
          .addSourceFile()
          .setResourceName('eboLib')
          .setIncludePosition('first');
        eventsExtension.getEventsBasedObjects().insertNew('MyCustomWidget', 0);

        // Declare platform metadata for the EBO so MetadataProvider resolves it.
        const platformExtension = new gd.PlatformExtension();
        const metadataHelper = new gd.MetadataDeclarationHelper();
        metadataHelper.declareExtension(platformExtension, eventsExtension);
        const methodNames = new gd.MapStringString();
        metadataHelper.generateObjectMetadata(
          project,
          platformExtension,
          eventsExtension,
          eventsExtension.getEventsBasedObjects().get('MyCustomWidget'),
          methodNames
        );
        methodNames.delete();
        metadataHelper.delete();
        gd.JsPlatform.get().addNewExtension(platformExtension);
        platformExtension.delete();

        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/my-project/scripts/eboLib.js': 'window.eboLib = true;',
        });

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
          const previewOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          previewOptions.setIsInGameEdition(true);
          previewOptions.setLayoutName('Scene');
          previewOptions.setShouldGenerateScenesEventsCode(false);

          expect(exporter.exportProjectForPixiPreview(previewOptions)).toBe(
            true
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            '/my-project/scripts/eboLib.js',
            '/fake-export-dir/extension-source-files/eboLib.js'
          );

          const indexHtmlWrite = fs.writeToFile.mock.calls.find(
            ([filePath]) => filePath === '/fake-export-dir/index.html'
          );
          const scriptSrcs = extractScriptSrcs(indexHtmlWrite[1]);
          expect(scriptSrcs[0]).toBe('extension-source-files/eboLib.js');

          previewOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('keeps external URLs verbatim in web previews and downloads them into extension-source-files/ in HTML5 export', () => {
        const extName = 'TestSourceFilesUrlExt';
        const cloudUrl =
          'https://project-resources.gdevelop.io/abc/scripts/data.js';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'cloudDataJs', includePosition: 'first' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'cloudDataJs', cloudUrl);
        addImageResource(project, 'heroImg', 'assets/hero.png');
        addActionUsingExtension(project, extName);

        const isUrl = (p) => p.startsWith('https://') || p.startsWith('http://');

        try {
          // 1. Web preview filesystem (URLs stay external, gdjsRoot is a CDN URL).
          const previewFs = makeFakeAbstractFileSystem(gd, {
            'https://cdn.example.com/GDJS/Runtime/index.html': fakeIndexHtmlContent,
          });
          previewFs.isAbsolute = (p) => isUrl(p) || path.posix.isAbsolute(p);
          previewFs.fileNameFrom = (p) =>
            isUrl(p) ? p : path.posix.basename(p);
          previewFs.makeAbsolute = (p, base) =>
            isUrl(p)
              ? p
              : isUrl(base)
              ? `${base}/${p}`
              : path.posix.resolve(base, p);
          previewFs.makeRelative = (p, base) =>
            isUrl(p) ? p : path.posix.relative(base, p);

          const previewExporter = new gd.Exporter(
            previewFs,
            'https://cdn.example.com/GDJS'
          );
          const previewOptions = new gd.PreviewExportOptions(
            project,
            'https://preview.example.com/in-game-editor-preview'
          );
          previewOptions.setIsInGameEdition(true);
          previewOptions.setLayoutName('Scene');
          previewOptions.setShouldGenerateScenesEventsCode(false);

          expect(
            previewExporter.exportProjectForPixiPreview(previewOptions)
          ).toBe(true);
          expect(previewFs.copyFile).not.toHaveBeenCalledWith(
            cloudUrl,
            expect.anything()
          );

          const previewIndexWrite = previewFs.writeToFile.mock.calls.find(
            ([filePath]) =>
              filePath ===
              'https://preview.example.com/in-game-editor-preview/index.html'
          );
          const previewScriptSrcs = extractScriptSrcs(previewIndexWrite[1]);
          expect(previewScriptSrcs[0]).toBe(cloudUrl);

          previewOptions.delete();
          previewExporter.delete();

          // 2. HTML5 whole-project export (URL downloaded into extension-source-files/data.js, NOT root data.js).
          const exportFs = makeFakeAbstractFileSystem(gd, {
            '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
            '/fake-gdjs-root/Runtime/Electron/LICENSE.GDevelop.txt': '',
          });
          exportFs.isAbsolute = (p) => isUrl(p) || path.posix.isAbsolute(p);
          exportFs.fileNameFrom = (p) => path.posix.basename(p);
          exportFs.makeAbsolute = (p, base) =>
            isUrl(p) ? p : path.posix.resolve(base, p);

          const html5Exporter = new gd.Exporter(exportFs, '/fake-gdjs-root');
          const exportOptions = new gd.ExportOptions(
            project,
            '/fake-export-dir'
          );
          expect(html5Exporter.exportWholePixiProject(exportOptions)).toBe(true);

          expect(exportFs.copyFile).toHaveBeenCalledWith(
            cloudUrl,
            '/fake-export-dir/extension-source-files/data.js'
          );
          expect(exportFs.copyFile).not.toHaveBeenCalledWith(
            cloudUrl,
            '/fake-export-dir/data.js'
          );
          expect(exportFs.copyFile).toHaveBeenCalledWith(
            '/my-project/assets/hero.png',
            '/fake-export-dir/hero.png'
          );

          const exportIndexWrite = exportFs.writeToFile.mock.calls.find(
            ([filePath]) => filePath === '/fake-export-dir/index.html'
          );
          const exportScriptSrcs = extractScriptSrcs(exportIndexWrite[1]);
          expect(exportScriptSrcs[0]).toBe('extension-source-files/data.js');
          expect(exportScriptSrcs).toContain('data.js');

          exportOptions.delete();
          html5Exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('omits failed-to-copy local source files from index.html and hot-reload scriptFiles', () => {
        const extName = 'TestMissingSourceFileExt';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'missingScript', includePosition: 'first' },
          { resourceName: 'validScript', includePosition: 'last' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'missingScript', 'scripts/missing.js');
        addJsResource(project, 'validScript', 'scripts/valid.js');
        addActionUsingExtension(project, extName);

        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/my-project/scripts/valid.js': 'window.valid = true;',
        });
        fs.copyFile.mockImplementation((srcPath) => {
          return srcPath !== '/my-project/scripts/missing.js';
        });

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
          const previewOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          previewOptions.setIsInGameEdition(true);
          previewOptions.setLayoutName('Scene');
          previewOptions.setShouldGenerateScenesEventsCode(false);

          expect(exporter.exportProjectForPixiPreview(previewOptions)).toBe(
            true
          );

          const indexHtmlWrite = fs.writeToFile.mock.calls.find(
            ([filePath]) => filePath === '/fake-export-dir/index.html'
          );
          const scriptSrcs = extractScriptSrcs(indexHtmlWrite[1]);
          expect(scriptSrcs).not.toContain(
            'extension-source-files/missing.js'
          );
          expect(scriptSrcs).toContain('extension-source-files/valid.js');

          const optionsElement = new gd.SerializerElement();
          exporter.serializeRuntimeGameOptions(previewOptions, optionsElement);
          const scriptFiles = JSON.parse(
            gd.Serializer.toJSON(optionsElement)
          ).scriptFiles;
          optionsElement.delete();

          expect(
            scriptFiles.find(
              (s) => s.path === 'extension-source-files/missing.js'
            )
          ).toBeUndefined();
          expect(
            scriptFiles.find((s) => s.path === 'extension-source-files/valid.js')
          ).toBeDefined();

          previewOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('escapes HTML attribute characters in script src and ignores javascript resources in serializeProjectData', () => {
        const extName = 'TestEscapingAndSerializeProjectDataExt';
        const urlWithQuery =
          'https://project-resources.gdevelop.io/lib.js?a=1&b=2';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'quoteScript', includePosition: 'first' },
          { resourceName: 'queryUrlScript', includePosition: 'last' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'quoteScript', 'scripts/my"lib.js');
        addJsResource(project, 'queryUrlScript', urlWithQuery);
        addImageResource(project, 'heroImg', 'assets/hero.png');
        addActionUsingExtension(project, extName);

        const isUrl = (p) => p.startsWith('https://') || p.startsWith('http://');
        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
          '/my-project/scripts/my"lib.js': 'window.quoted = true;',
        });
        fs.isAbsolute = (p) => isUrl(p) || path.posix.isAbsolute(p);
        fs.fileNameFrom = (p) => (isUrl(p) ? p : path.posix.basename(p));
        fs.makeAbsolute = (p, base) =>
          isUrl(p) ? p : path.posix.resolve(base, p);

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
          const previewOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          previewOptions.setIsInGameEdition(false);
          previewOptions.setLayoutName('Scene');

          expect(exporter.exportProjectForPixiPreview(previewOptions)).toBe(
            true
          );

          const indexHtmlWrite = fs.writeToFile.mock.calls.find(
            ([filePath]) => filePath === '/fake-export-dir/index.html'
          );
          expect(indexHtmlWrite[1]).toContain(
            '<script src="extension-source-files/my%22lib.js" crossorigin="anonymous"></script>'
          );
          expect(indexHtmlWrite[1]).toContain(
            '<script src="https://project-resources.gdevelop.io/lib.js?a=1&amp;b=2" crossorigin="anonymous"></script>'
          );

          // serializeProjectData in non-in-game preview ignores javascript resources
          // just like ExportResources does.
          const projectDataElement = new gd.SerializerElement();
          exporter.serializeProjectData(
            project,
            previewOptions,
            projectDataElement
          );
          const projectData = JSON.parse(
            gd.Serializer.toJSON(projectDataElement)
          );
          projectDataElement.delete();

          const jsResource = projectData.resources.resources.find(
            (r) => r.name === 'quoteScript'
          );
          const imgResource = projectData.resources.resources.find(
            (r) => r.name === 'heroImg'
          );
          expect(jsResource.file).toBe('scripts/my"lib.js');
          expect(imgResource.file).toBe('hero.png');

          previewOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });

      it('does not read URL contents when computing hashes on a downloading filesystem', () => {
        const extName = 'TestDownloadingFsHashGuardExt';
        const cloudUrl = 'https://project-resources.gdevelop.io/abc/lib.js';
        registerExtensionWithSourceFiles(extName, [
          { resourceName: 'cloudLib', includePosition: 'last' },
        ]);

        const project = gd.ProjectHelper.createNewGDJSProject();
        project.setProjectFile('/my-project/game.json');
        addJsResource(project, 'cloudLib', cloudUrl);
        addActionUsingExtension(project, extName);

        const isUrl = (p) => p.startsWith('https://') || p.startsWith('http://');
        const fs = makeFakeAbstractFileSystem(gd, {
          '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
        });
        fs.isAbsolute = (p) => isUrl(p) || path.posix.isAbsolute(p);
        fs.fileNameFrom = (p) => path.posix.basename(p);
        fs.makeAbsolute = (p, base) =>
          isUrl(p) ? p : path.posix.resolve(base, p);

        try {
          const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
          const previewOptions = new gd.PreviewExportOptions(
            project,
            '/fake-export-dir'
          );
          previewOptions.setIsInGameEdition(true);
          previewOptions.setLayoutName('Scene');
          previewOptions.setShouldGenerateScenesEventsCode(false);

          // Must not throw by calling fs.readFile on the remote URL.
          expect(exporter.exportProjectForPixiPreview(previewOptions)).toBe(
            true
          );
          expect(fs.copyFile).toHaveBeenCalledWith(
            cloudUrl,
            '/fake-export-dir/extension-source-files/lib.js'
          );

          previewOptions.delete();
          exporter.delete();
        } finally {
          gd.JsPlatform.get().removeExtension(extName);
          project.delete();
        }
      });
    });

    it('uses the new version of an extension after an export stopped by an error', () => {
      const platform = gd.JsPlatform.get();
      const actionType = 'ChangingExtension::DoSomething';
      const addExtension = (version) => {
        const extension = new gd.PlatformExtension();
        extension.setExtensionInformation('ChangingExtension', '', '', '', '');
        extension
          .addAction('DoSomething', version, '', '', '', '', '')
          .setFunctionName(`gdjs.changingExtension.${version}`)
          .addIncludeFile(`${version}.js`);
        platform.addNewExtension(extension);
        extension.delete();
      };
      const getActionFullName = () =>
        gd.MetadataProvider.getActionMetadata(
          platform,
          actionType
        ).getFullName();

      const project = gd.ProjectHelper.createNewGDJSProject();
      const event = project
        .insertNewLayout('Scene', 0)
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
      const action = new gd.Instruction();
      action.setType(actionType);
      gd.asStandardEvent(event).getActions().insert(action, 0);
      action.delete();

      const fs = makeFakeAbstractFileSystem(gd, {
        '/fake-gdjs-root/Runtime/index.html': fakeIndexHtmlContent,
        '/fake-gdjs-root/Runtime/Electron/LICENSE.GDevelop.txt': '',
      });
      const exportProject = () => {
        fs.writeToFile.mockClear();
        const exporter = new gd.Exporter(fs, '/fake-gdjs-root');
        const exportOptions = new gd.ExportOptions(project, '/fake-export-dir');
        expect(exporter.exportWholePixiProject(exportOptions)).toBe(true);
        exportOptions.delete();
        exporter.delete();
        return fs.writeToFile.mock.calls
          .map(([, content]) => content)
          .join('\n');
      };

      addExtension('version1');
      fs.writeToFile.mockImplementationOnce(() => {
        throw new Error('Fake error while writing a file.');
      });
      expect(exportProject).toThrow('Fake error while writing a file.');

      addExtension('version2');
      expect(getActionFullName()).toBe('version2');
      const writtenContent = exportProject();
      expect(writtenContent).toMatch('version2.js');
      expect(writtenContent).toMatch('gdjs.changingExtension.version2');
      expect(writtenContent).not.toMatch('version1');

      platform.removeExtension('ChangingExtension');
      expect(getActionFullName()).toBe('');
      project.delete();
    });
  });

  describe('LayoutCodeGenerator', () => {
    it('can generate code for a layout', function () {
      const project = gd.ProjectHelper.createNewGDJSProject();
      const layout = project.insertNewLayout('Scene', 0);

      // Create a repeat event with a trigger once
      const evt = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Repeat', 0);
      gd.asRepeatEvent(evt).setRepeatExpressionPlainString('5+4+3+2+1');
      const condition = new gd.Instruction();
      condition.setType('BuiltinCommonInstructions::Once');
      gd.asRepeatEvent(evt).getConditions().insert(condition, 0);
      condition.delete();

      const layoutCodeGenerator = new gd.LayoutCodeGenerator(project);
      const diagnosticReport = new gd.DiagnosticReport();
      const code = layoutCodeGenerator.generateLayoutCompleteCode(
        layout,
        new gd.SetString(),
        diagnosticReport,
        true
      );
      diagnosticReport.delete();
      layoutCodeGenerator.delete();
      project.delete();

      // The loop is using a counter somewhere
      expect(code).toMatch('repeatCount');

      // Trigger once is used in a condition
      expect(code).toMatch('runtimeScene.getOnceTriggers().triggerOnce');
    });

    it('can generate code for else events', function () {
      const project = gd.ProjectHelper.createNewGDJSProject();
      const layout = project.insertNewLayout('Scene', 0);

      const standardEvent = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
      const elseEvent = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Else', 1);

      const standardCondition = new gd.Instruction();
      standardCondition.setType('BuiltinCommonInstructions::Always');
      gd.asStandardEvent(standardEvent).getConditions().insert(standardCondition, 0);
      standardCondition.delete();

      const standardAction = new gd.Instruction();
      standardAction.setType('BuiltinCommonInstructions::SetNumberVariable');
      standardAction.setParametersCount(3);
      standardAction.setParameter(0, 'MyVariable');
      standardAction.setParameter(1, '=');
      standardAction.setParameter(2, '1');
      gd.asStandardEvent(standardEvent).getActions().insert(standardAction, 0);
      standardAction.delete();

      const elseAction = new gd.Instruction();
      elseAction.setType('BuiltinCommonInstructions::SetNumberVariable');
      elseAction.setParametersCount(3);
      elseAction.setParameter(0, 'MyVariable');
      elseAction.setParameter(1, '=');
      elseAction.setParameter(2, '2');
      gd.asElseEvent(elseEvent).getActions().insert(elseAction, 0);
      elseAction.delete();

      const layoutCodeGenerator = new gd.LayoutCodeGenerator(project);
      const diagnosticReport = new gd.DiagnosticReport();
      const code = layoutCodeGenerator.generateLayoutCompleteCode(
        layout,
        new gd.SetString(),
        diagnosticReport,
        true
      );
      diagnosticReport.delete();
      layoutCodeGenerator.delete();
      project.delete();

      expect(code).toMatch('elseEventsChainSatisfied');
    });
    it('does not generate code for improperly set up actions/conditions', function () {
      const project = gd.ProjectHelper.createNewGDJSProject();
      const layout = project.insertNewLayout('Scene', 0);
      const evt = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
      layout.getObjects().insertNewObject(project, 'Sprite', 'MyObject', 0);
      layout
        .getObjects()
        .insertNewObject(project, 'TextObject::Text', 'MyTextObject', 0);
      layout
        .getObjects()
        .insertNewObject(
          project,
          'FakeObjectWithUnsupportedCapability::FakeObjectWithUnsupportedCapability',
          'MyFakeObjectWithUnsupportedCapability',
          0
        );

      // Valid action (to check code generation is done).
      {
        const action = new gd.Instruction();
        action.setType('ChangeAnimation');
        action.setParametersCount(4);
        action.setParameter(0, 'MyObject');
        action.setParameter(1, '=');
        action.setParameter(2, '2');
        gd.asStandardEvent(evt).getActions().insert(action, 0);
        action.delete();
      }

      // Action with mismatched object type.
      {
        const mismatchedObjectTypeAction = new gd.Instruction();
        mismatchedObjectTypeAction.setType('ChangeAnimation');
        mismatchedObjectTypeAction.setParametersCount(4);
        mismatchedObjectTypeAction.setParameter(0, 'MyTextObject');
        mismatchedObjectTypeAction.setParameter(1, '=');
        mismatchedObjectTypeAction.setParameter(2, '2');
        gd.asStandardEvent(evt)
          .getActions()
          .insert(mismatchedObjectTypeAction, 1);
        mismatchedObjectTypeAction.delete();
      }

      // Action with an unknown object.
      {
        const unknownObjectAction = new gd.Instruction();
        unknownObjectAction.setType('ChangeAnimation');
        unknownObjectAction.setParametersCount(4);
        unknownObjectAction.setParameter(0, 'UnknownObject');
        unknownObjectAction.setParameter(1, '=');
        unknownObjectAction.setParameter(2, '2');
        gd.asStandardEvent(evt).getActions().insert(unknownObjectAction, 2);
        unknownObjectAction.delete();
      }

      // Action that is unknown.
      {
        const unknownAction = new gd.Instruction();
        unknownAction.setType('UnknownExtension::NotExistingInstruction');
        unknownAction.setParametersCount(1);
        unknownAction.setParameter(0, 'Anything');
        gd.asStandardEvent(evt).getActions().insert(unknownAction, 3);
        unknownAction.delete();
      }

      // Action for an object not having the required capability.
      {
        const unsupportedCapabilityAction = new gd.Instruction();
        unsupportedCapabilityAction.setType(
          'EffectCapability::EffectBehavior::EnableEffect'
        );
        unsupportedCapabilityAction.setParametersCount(4);
        unsupportedCapabilityAction.setParameter(
          0,
          'MyFakeObjectWithUnsupportedCapability'
        );
        unsupportedCapabilityAction.setParameter(1, 'Effect');
        unsupportedCapabilityAction.setParameter(1, '"MyEffect"');
        unsupportedCapabilityAction.setParameter(2, 'yes');
        gd.asStandardEvent(evt)
          .getActions()
          .insert(unsupportedCapabilityAction, 4);
        unsupportedCapabilityAction.delete();
      }

      const layoutCodeGenerator = new gd.LayoutCodeGenerator(project);
      const diagnosticReport = new gd.DiagnosticReport();
      const code = layoutCodeGenerator.generateLayoutCompleteCode(
        layout,
        new gd.SetString(),
        diagnosticReport,
        true
      );
      diagnosticReport.delete();
      layoutCodeGenerator.delete();
      project.delete();

      // Animation is set to 2 for MyObject
      expect(code).toMatch(
        'gdjs.SceneCode.GDMyObjectObjects1[i].setAnimation(2);'
      );

      // Check that the action with a wrong object was not generated.
      expect(code).toMatch('/* Mismatched object type - skipped. */');

      // Check that the action with a wrong object was not generated.
      expect(code).toMatch('/* Unknown object - skipped. */');

      // Check that the unknown action was not generated.
      expect(code).toMatch('/* Unknown instruction - skipped. */');

      // Check that the action for an object not having the required capability was not generated.
      expect(code).toEqual(
        expect.not.stringContaining(
          'gdjs.SceneCode.GDMyFakeObjectWithUnsupportedCapabilityObjects1[i].getBehavior("Effect")'
        )
      );
    });
    it('does not generate code for improperly set up action/conditions, with groups', function () {
      const project = gd.ProjectHelper.createNewGDJSProject();
      const layout = project.insertNewLayout('Scene', 0);
      const evt = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
      layout.getObjects().insertNewObject(project, 'Sprite', 'MySprite', 0);
      const obj = layout
        .getObjects()
        .insertNewObject(
          project,
          'FakeObjectWithUnsupportedCapability::FakeObjectWithUnsupportedCapability',
          'MyFakeObjectWithUnsupportedCapability',
          0
        );

      const group = layout
        .getObjects()
        .getObjectGroups()
        .insertNew('MyGroup', 0);
      group.addObject('MySprite');
      group.addObject('MyFakeObjectWithUnsupportedCapability');

      // Valid action (to check code generation is done).
      {
        const action = new gd.Instruction();
        action.setType('ChangeLayer');
        action.setParametersCount(2);
        action.setParameter(0, 'MyGroup');
        action.setParameter(1, '"New layer"');
        gd.asStandardEvent(evt).getActions().insert(action, 0);
        action.delete();
      }

      // Action for an object not having the required capability.
      {
        const unsupportedCapabilityAction = new gd.Instruction();
        unsupportedCapabilityAction.setType(
          'EffectCapability::EffectBehavior::EnableEffect'
        );
        unsupportedCapabilityAction.setParametersCount(4);
        unsupportedCapabilityAction.setParameter(0, 'MyGroup');
        unsupportedCapabilityAction.setParameter(1, 'Effect');
        unsupportedCapabilityAction.setParameter(2, '"MyEffect"');
        unsupportedCapabilityAction.setParameter(3, 'yes');
        gd.asStandardEvent(evt)
          .getActions()
          .insert(unsupportedCapabilityAction, 1);
        unsupportedCapabilityAction.delete();
      }

      const layoutCodeGenerator = new gd.LayoutCodeGenerator(project);
      const diagnosticReport = new gd.DiagnosticReport();
      const code = layoutCodeGenerator.generateLayoutCompleteCode(
        layout,
        new gd.SetString(),
        diagnosticReport,
        true
      );
      diagnosticReport.delete();
      layoutCodeGenerator.delete();
      project.delete();

      // Layer can be changed for both object instances.
      expect(code).toMatch(
        'gdjs.SceneCode.GDMySpriteObjects1[i].setLayer("New layer");'
      );
      expect(code).toMatch(
        'gdjs.SceneCode.GDMyFakeObjectWithUnsupportedCapabilityObjects1[i].setLayer("New layer");'
      );

      // Check that the action with an object not having the required capability
      // was not generated for this object,
      // but generated for the Sprite supporting this capability.
      expect(code).toMatch(
        'gdjs.SceneCode.GDMySpriteObjects1[i].getBehavior("Effect").enableEffect("MyEffect", true);'
      );
      expect(code).toEqual(
        expect.not.stringContaining(
          'gdjs.SceneCode.GDMyFakeObjectWithUnsupportedCapabilityObjects1[i].getBehavior("Effect")'
        )
      );
    });
  });

  describe('EventsFunctionsExtensionCodeGenerator', () => {
    it('can generate code for an events function', function () {
      const project = new gd.ProjectHelper.createNewGDJSProject();

      const includeFiles = new gd.SetString();
      const eventsFunction = new gd.EventsFunction();

      // Create a function accepting 4 parameters:
      const parameters = eventsFunction.getParameters();
      parameters
        .insertNewParameter('MyObject', 0)
        .setType('objectList')
        .setDescription('The first object to be used');
      parameters
        .insertNewParameter('MyNumber', 1)
        .setType('expression')
        .setDescription('Some number');
      parameters
        .insertNewParameter('MySprite', 2)
        .setType('objectList')
        .setDescription('The second object to be used, a sprite')
        .setExtraInfo('Sprite');
      parameters
        .insertNewParameter('MyString', 3)
        .setType('string')
        .setDescription('Some string')
        .setExtraInfo('Sprite');

      // Create a repeat event with...
      const eventsList = eventsFunction.getEvents();

      const evt = eventsList.insertNewEvent(
        project,
        'BuiltinCommonInstructions::Repeat',
        0
      );
      gd.asRepeatEvent(evt).setRepeatExpressionPlainString('5+4+3+2+1');

      // ...a trigger once condition...
      const condition = new gd.Instruction();
      condition.setType('BuiltinCommonInstructions::Once');
      gd.asRepeatEvent(evt).getConditions().insert(condition, 0);

      // ...and an action to update a variable of MyObject
      const action = new gd.Instruction();
      action.setType('ModVarObjet');
      action.setParametersCount(4);
      action.setParameter(0, 'MyObject');
      action.setParameter(1, 'ObjectVariable');
      action.setParameter(2, '+');
      action.setParameter(3, '42');
      gd.asRepeatEvent(evt).getActions().insert(action, 0);

      const action2 = new gd.Instruction();
      action2.setType('ModVarObjet');
      action2.setParametersCount(4);
      action2.setParameter(0, 'MyObject');
      action2.setParameter(1, 'ObjectVariable2');
      action2.setParameter(2, '=');
      action2.setParameter(
        3,
        'GetArgumentAsNumber("MyNumber") + ToNumber(GetArgumentAsString("MyString"))'
      );
      gd.asRepeatEvent(evt).getActions().insert(action2, 1);

      const namespace = 'gdjs.eventsFunction.myTest';
      const extension = new gd.EventsFunctionsExtension();
      const eventsFunctionsExtensionCodeGenerator = new gd.EventsFunctionsExtensionCodeGenerator(
        project
      );
      const code = eventsFunctionsExtensionCodeGenerator.generateFreeEventsFunctionCompleteCode(
        extension,
        eventsFunction,
        namespace,
        includeFiles,
        true
      );

      // Check that the function name is properly generated
      expect(code).toMatch(namespace + '.func = function(');

      // Check that the context for the events function is here...
      expect(code).toMatch('function(runtimeScene, eventsFunctionContext)');
      expect(code).toMatch('var eventsFunctionContext =');

      // Check that the parameters, with the (optional) context of the parent function,
      // are all here
      expect(code).toMatch(
        'function(runtimeScene, MyObject, MyNumber, MySprite, MyString, parentEventsFunctionContext)'
      );

      // ...and objects should be able to get queried...
      expect(code).toMatch('"MyObject": MyObject');
      expect(code).toMatch('"MySprite": MySprite');

      // ...and arguments should be able to get queried too:
      expect(code).toMatch('if (argName === "MyNumber") return MyNumber;');
      expect(code).toMatch('if (argName === "MyString") return MyString;');

      // GetArgumentAsString("MyString") should be generated code to query and cast as a string
      // the argument
      expect(code).toMatch(
        '("" + eventsFunctionContext.getArgument("MyString"))'
      );

      // GetArgumentAsNumber("MyNumber") should be generated code to query and cast as a string
      // the argument
      expect(code).toMatch(
        '(Number(eventsFunctionContext.getArgument("MyNumber")) || 0)'
      );

      // The loop is using a counter somewhere
      expect(code).toMatch('repeatCount');

      // Trigger once is used in a condition
      expect(code).toMatch(
        'eventsFunctionContext.getOnceTriggers().triggerOnce'
      );

      // A variable has 42 added to it
      expect(code).toMatch('getVariables().get("ObjectVariable")).add(42)');

      condition.delete();
      action.delete();
      extension.delete();
    });

    it('can generate code for an events function, with groups', function () {
      const project = new gd.ProjectHelper.createNewGDJSProject();

      const includeFiles = new gd.SetString();
      const eventsFunction = new gd.EventsFunction();

      // Create a function accepting 2 parameters:
      const parameters = eventsFunction.getParameters();
      parameters
        .insertNewParameter('MyObject', 0)
        .setType('objectList')
        .setDescription('The first object to be used');
      parameters
        .insertNewParameter('MySprite', 1)
        .setType('objectList')
        .setDescription('The second object to be used, a sprite')
        .setExtraInfo('Sprite');

      // And with a group:
      const group = eventsFunction.getObjectGroups().insertNew('MyGroup', 0);
      group.addObject('MyObject');
      group.addObject('MySprite');

      // Create a repeat event with...
      const eventsList = eventsFunction.getEvents();

      const evt = eventsList.insertNewEvent(
        project,
        'BuiltinCommonInstructions::Repeat',
        0
      );
      gd.asRepeatEvent(evt).setRepeatExpressionPlainString('5+4+3+2+1');

      // ...an action to update a variable of the group of objects
      const action = new gd.Instruction();
      action.setType('ModVarObjet');
      action.setParametersCount(4);
      action.setParameter(0, 'MyGroup');
      action.setParameter(1, 'ObjectVariable');
      action.setParameter(2, '+');
      action.setParameter(3, '42');
      gd.asRepeatEvent(evt).getActions().insert(action, 0);

      const namespace = 'gdjs.eventsFunction.myTest';
      const eventsFunctionsExtensionCodeGenerator = new gd.EventsFunctionsExtensionCodeGenerator(
        project
      );
      const code = eventsFunctionsExtensionCodeGenerator.generateFreeEventsFunctionCompleteCode(
        new gd.EventsFunctionsExtension(),
        eventsFunction,
        namespace,
        includeFiles,
        true
      );

      // Check that the function name is properly generated
      expect(code).toMatch(namespace + '.func = function(');

      // Check that the context for the events function is here...
      expect(code).toMatch('function(runtimeScene, eventsFunctionContext)');
      expect(code).toMatch('var eventsFunctionContext =');

      // Check that the parameters, with the (optional) context of the parent function,
      // are all here
      expect(code).toMatch(
        'function(runtimeScene, MyObject, MySprite, parentEventsFunctionContext)'
      );

      // ...and objects should be able to get queried...
      expect(code).toMatch('"MyObject": MyObject');
      expect(code).toMatch('"MySprite": MySprite');

      // Variables of both MyObject and MySprite should have 42 added:
      expect(code).toMatch(
        'GDMyObjectObjects2[i].getVariables().get("ObjectVariable")).add(42)'
      );
      expect(code).toMatch(
        'GDMySpriteObjects2[i].getVariables().get("ObjectVariable")).add(42)'
      );

      action.delete();
    });
  });

  describe('TextObject', function () {
    it('should expose TextObject specific methods', function () {
      var object = new gd.TextObject('MyTextObject');
      object.setText('Hello');
      object.setFontName('Hello.ttf');
      object.setCharacterSize(10);
      object.setBold(true);
      object.setColor('1;2;3');

      expect(object.getText()).toBe('Hello');
      expect(object.getFontName()).toBe('Hello.ttf');
      expect(object.getCharacterSize()).toBe(10);
      expect(object.isBold()).toBe(true);
      expect(object.getColor()).toBe('1;2;3');
    });

    it('can generate code for the Color expression', function () {
      const project = gd.ProjectHelper.createNewGDJSProject();
      const layout = project.insertNewLayout('Scene', 0);
      layout
        .getObjects()
        .insertNewObject(project, 'TextObject::Text', 'MyTextObject', 0);

      const evt = layout
        .getEvents()
        .insertNewEvent(project, 'BuiltinCommonInstructions::Standard', 0);
      const action = new gd.Instruction();
      action.setType('TextObject::String');
      action.setParametersCount(3);
      action.setParameter(0, 'MyTextObject');
      action.setParameter(1, '=');
      action.setParameter(2, 'MyTextObject.Color()');
      gd.asStandardEvent(evt).getActions().insert(action, 0);
      action.delete();

      const layoutCodeGenerator = new gd.LayoutCodeGenerator(project);
      const diagnosticReport = new gd.DiagnosticReport();
      const code = layoutCodeGenerator.generateLayoutCompleteCode(
        layout,
        new gd.SetString(),
        diagnosticReport,
        true
      );
      const errorCount = diagnosticReport.count();
      diagnosticReport.delete();
      layoutCodeGenerator.delete();
      project.delete();

      expect(errorCount).toBe(0);
      expect(code).toMatch('.getColor()');
    });
  });
  describe('TiledSpriteObject', function () {
    it('should expose TiledSpriteObject specific methods', function () {
      var object = new gd.TiledSpriteObject('MyTiledSpriteObject');
      object.setTexture('MyImageName');
      expect(object.getTexture()).toBe('MyImageName');
    });
  });
  describe('PanelSpriteObject', function () {
    it('should expose PanelSpriteObject specific methods', function () {
      var object = new gd.PanelSpriteObject('MyPanelSpriteObject');
      object.setTexture('MyImageName');
      expect(object.getTexture()).toBe('MyImageName');
    });
  });
  describe('ShapePainterObject', function () {
    it('should expose ShapePainterObject specific methods', function () {
      var object = new gd.ShapePainterObject('MyShapePainterObject');
      object.setCoordinatesAbsolute();
      expect(object.areCoordinatesAbsolute()).toBe(true);
      object.setCoordinatesRelative();
      expect(object.areCoordinatesAbsolute()).toBe(false);
    });
  });
  describe('ShapePainterObject', function () {
    it('should expose ShapePainterObject specific methods', function () {
      var object = new gd.ShapePainterObject('MyShapePainterObject');
      object.setClearBetweenFrames(true);
      expect(object.isClearedBetweenFrames()).toBe(true);
      object.setClearBetweenFrames(false);
      expect(object.isClearedBetweenFrames()).toBe(false);
    });
  });
  describe('TextEntryObject', function () {
    it('should expose TextEntryObject', function () {
      var object = new gd.TextEntryObject('MyTextEntryObject');
    });
  });
  describe('ParticleEmitterObject', function () {
    it('should expose ParticleEmitterObject', function () {
      var object = new gd.ParticleEmitterObject('MyParticleEmitterObject');
    });
  });
  describe('JsCodeEvent', function () {
    it('can store its code', function () {
      var event = new gd.JsCodeEvent();
      event.setInlineCode('console.log("Hello world");');
      expect(event.getInlineCode()).toBe('console.log("Hello world");');
    });
    it('can store the objects to pass as parameter', function () {
      var event = new gd.JsCodeEvent();
      event.setParameterObjects('MyObject');
      expect(event.getParameterObjects()).toBe('MyObject');
    });
    it("can store if it's expanded or not", function () {
      var event = new gd.JsCodeEvent();
      expect(event.isEventsSheetExpanded()).toBe(false);
      event.setEventsSheetExpanded(true);
      expect(event.isEventsSheetExpanded()).toBe(true);
    });
    it('can be cloned', function () {
      var event = new gd.JsCodeEvent();
      event.setInlineCode('console.log("Hello world 2");');
      event.setParameterObjects('MyObject2');

      var cloneEvent = event.clone();
      expect(cloneEvent.getParameterObjects()).toBe('MyObject2');
      expect(cloneEvent.getInlineCode()).toBe('console.log("Hello world 2");');
    });
  });
});
