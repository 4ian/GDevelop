describe('gdjs.RuntimeGameRenderer canvas tests', () => {
    let runtimeGame;
    let renderer;
    let gameContainer;

    beforeEach(() => {
        runtimeGame = gdjs.getPixiRuntimeGame();
        renderer = runtimeGame.getRenderer();
        gameContainer = document.createElement('div');
    });

    it('should correctly create standard canvas and domElementsContainer', () => {
        renderer.createStandardCanvas(gameContainer);

        const actualGameCanvas = renderer.getCanvas();
        const actualDomElementsContainer = renderer.getDomElementContainer();

        expect(actualGameCanvas).to.not.be(null);
        expect(actualDomElementsContainer).to.not.be(null);
        expect(actualGameCanvas.parentElement).to.be(gameContainer);
        expect(actualDomElementsContainer.parentElement).to.be(gameContainer);
    });

    it('should correctly initialize external canvas and create domElementsContainer', () => {
        const gameCanvas = document.createElement('canvas');
        gameContainer.appendChild(gameCanvas);
        renderer.initializeRenderers(gameCanvas);
        renderer.initializeCanvas(gameCanvas);

        const actualGameCanvas = renderer.getCanvas();
        const actualDomElementsContainer = renderer.getDomElementContainer();

        expect(actualGameCanvas).to.not.be(null);
        expect(actualDomElementsContainer).to.not.be(null);
        expect(actualGameCanvas).to.be(gameCanvas);
        expect(actualDomElementsContainer.parentElement).to.be(gameContainer);
    });

    it('should remove canvas and domElementsContainer on dispose', () => {
        renderer.createStandardCanvas(gameContainer);

        const actualGameCanvas = renderer.getCanvas();
        const actualDomElementsContainer = renderer.getDomElementContainer();

        expect(actualGameCanvas).to.not.be(null);
        expect(actualDomElementsContainer).to.not.be(null);
        expect(actualGameCanvas.parentElement).to.be(gameContainer);
        expect(actualDomElementsContainer.parentElement).to.be(gameContainer);

        runtimeGame.dispose(true);

        const actualGameCanvasAfterDispose = renderer.getCanvas();
        const actualDomElementsContainerAfterDispose = renderer.getDomElementContainer();

        expect(actualGameCanvasAfterDispose).to.be(null);
        expect(actualDomElementsContainerAfterDispose).to.be(null);

        expect(gameContainer.childNodes.length).to.be(0);
    });
});

['none', 'MSAA'].forEach((antialiasingMode) => {
    describe('gdjs.RuntimeGameRenderer shared stencil buffer (' + antialiasingMode + ')', () => {
        let runtimeGame;
        let renderer;

        beforeEach(() => {
            runtimeGame = gdjs.getPixiRuntimeGame({
                propertiesOverrides: {
                    windowWidth: 32,
                    windowHeight: 16,
                    antialiasingMode,
                },
            });
            renderer = runtimeGame.getRenderer();
            renderer.createStandardCanvas(document.createElement('div'));
        });

        afterEach(() => runtimeGame.dispose(true));

        it('shares a stencil-enabled WebGL context between Three.js and PixiJS', () => {
            const threeRenderer = renderer.getThreeRenderer();
            expect(threeRenderer).to.not.be(null);
            const gl = threeRenderer.getContext();

            expect(renderer.getPIXIRenderer().gl).to.be(gl);
            expect(gl.getParameter(gl.FRAMEBUFFER_BINDING)).to.be(null);
            expect(gl.getContextAttributes().stencil).to.be(true);
            expect(gl.getParameter(gl.STENCIL_BITS)).to.be.greaterThan(0);
        });

        it('renders a Three.js material only where the stencil mask was written', () => {
            const threeRenderer = renderer.getThreeRenderer();
            expect(threeRenderer).to.not.be(null);
            const gl = threeRenderer.getContext();
            const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
            const geometry = new THREE.PlaneGeometry(2, 2);
            const maskMaterial = new THREE.MeshBasicMaterial({
                colorWrite: false,
                depthWrite: false,
                depthTest: false,
                stencilWrite: true,
                stencilRef: 1,
                stencilFunc: THREE.AlwaysStencilFunc,
                stencilFail: THREE.KeepStencilOp,
                stencilZFail: THREE.KeepStencilOp,
                stencilZPass: THREE.ReplaceStencilOp,
            });
            const material = new THREE.MeshBasicMaterial({
                color: 0xff0000,
                depthWrite: false,
                depthTest: false,
                stencilWrite: true,
                stencilRef: 1,
                stencilFunc: THREE.EqualStencilFunc,
                stencilFail: THREE.KeepStencilOp,
                stencilZFail: THREE.KeepStencilOp,
                stencilZPass: THREE.KeepStencilOp,
            });
            try {
                threeRenderer.setRenderTarget(null);
                expect(gl.getParameter(gl.FRAMEBUFFER_BINDING)).to.be(null);
                expect(gl.drawingBufferWidth).to.be(32);
                expect(gl.drawingBufferHeight).to.be(16);
                threeRenderer.setClearColor(0x000000, 1);
                threeRenderer.clear(true, true, true);
                const mask = new THREE.Mesh(geometry, maskMaterial);
                mask.scale.x = 0.5;
                mask.position.x = -0.5;
                const maskScene = new THREE.Scene();
                maskScene.add(mask);
                threeRenderer.render(maskScene, camera);

                const scene = new THREE.Scene();
                scene.add(new THREE.Mesh(geometry, material));
                threeRenderer.render(scene, camera);

                const pixel = new Uint8Array(4);
                gl.readPixels(8, 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
                expect(Array.from(pixel)).to.eql([255, 0, 0, 255]);
                gl.readPixels(24, 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
                expect(Array.from(pixel)).to.eql([0, 0, 0, 255]);

                material.stencilWrite = false;
                threeRenderer.render(scene, camera);
                gl.readPixels(24, 8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
                expect(Array.from(pixel)).to.eql([255, 0, 0, 255]);
            } finally {
                geometry.dispose();
                maskMaterial.dispose();
                material.dispose();
            }
        });
    });
});

describe('gdjs.RuntimeGameRenderer Electron detection', () => {
    let originalRequireDescriptor;
    let originalProcessDescriptor;
    let consoleErrorStub;

    beforeEach(() => {
        originalRequireDescriptor = Object.getOwnPropertyDescriptor(
            window,
            'require'
        );
        originalProcessDescriptor = Object.getOwnPropertyDescriptor(
            window,
            'process'
        );
        consoleErrorStub = sinon.stub(console, 'error');
    });

    afterEach(() => {
        consoleErrorStub.restore();

        if (originalRequireDescriptor) {
            Object.defineProperty(window, 'require', originalRequireDescriptor);
        } else {
            delete /** @type {any} */ (window).require;
        }

        if (originalProcessDescriptor) {
            Object.defineProperty(window, 'process', originalProcessDescriptor);
        } else {
            delete /** @type {any} */ (window).process;
        }
    });

    it('does not call a non-Electron global require (e.g. AMD/RequireJS)', () => {
        const amdRequire = sinon.stub().throws(
            new Error('Module name "@electron/remote" has not been loaded yet')
        );
        /** @type {any} */ (window).require = amdRequire;
        delete /** @type {any} */ (window).process;

        const runtimeGame = gdjs.getPixiRuntimeGame();
        const renderer = runtimeGame.getRenderer();

        expect(gdjs.hasNodeJsRequire()).to.be(false);
        expect(gdjs.hasElectronNodeIntegration()).to.be(false);
        expect(renderer.getElectronRemote()).to.be(null);
        expect(renderer.getElectron()).to.be(null);
        expect(amdRequire.called).to.be(false);
        expect(consoleErrorStub.called).to.be(false);
    });

    it('does not call a non-CommonJS require even when process.versions.electron is set', () => {
        const amdRequire = sinon.stub().throws(
            new Error('Module name "electron" has not been loaded yet')
        );
        /** @type {any} */ (window).require = amdRequire;
        /** @type {any} */ (window).process = {
            versions: { node: '20.0.0', electron: '45.2.3' },
        };

        const runtimeGame = gdjs.getPixiRuntimeGame();
        const renderer = runtimeGame.getRenderer();

        expect(gdjs.hasNodeJsRequire()).to.be(false);
        expect(gdjs.hasElectronNodeIntegration()).to.be(false);
        expect(renderer.getElectronRemote()).to.be(null);
        expect(renderer.getElectron()).to.be(null);
        expect(amdRequire.called).to.be(false);
        expect(consoleErrorStub.called).to.be(false);
    });

    it('does not call require in a non-Electron Node.js environment', () => {
        const nodeRequire = sinon.stub().throws(new Error('MODULE_NOT_FOUND'));
        /** @type {any} */ (nodeRequire).resolve = sinon.stub();
        /** @type {any} */ (window).require = nodeRequire;
        /** @type {any} */ (window).process = { versions: { node: '20.0.0' } };

        const runtimeGame = gdjs.getPixiRuntimeGame();
        const renderer = runtimeGame.getRenderer();

        expect(gdjs.hasNodeJsRequire()).to.be(true);
        expect(gdjs.hasElectronNodeIntegration()).to.be(false);
        expect(renderer.getElectronRemote()).to.be(null);
        expect(renderer.getElectron()).to.be(null);
        expect(nodeRequire.called).to.be(false);
        expect(consoleErrorStub.called).to.be(false);
    });

    it('loads electron and @electron/remote when running in Electron with Node integration', () => {
        const fakeElectron = { shell: { openExternal: sinon.stub() } };
        const fakeRemote = {
            getCurrentWindow: () => ({ isFullScreen: () => true }),
        };
        const electronRequire = sinon.stub();
        electronRequire.withArgs('electron').returns(fakeElectron);
        electronRequire.withArgs('@electron/remote').returns(fakeRemote);
        /** @type {any} */ (electronRequire).resolve = sinon.stub();
        /** @type {any} */ (window).require = electronRequire;
        /** @type {any} */ (window).process = {
            versions: { node: '20.0.0', electron: '45.2.3' },
        };

        const runtimeGame = gdjs.getPixiRuntimeGame();
        const renderer = runtimeGame.getRenderer();

        expect(gdjs.hasNodeJsRequire()).to.be(true);
        expect(gdjs.hasElectronNodeIntegration()).to.be(true);
        expect(renderer.getElectron()).to.be(fakeElectron);
        expect(renderer.getElectronRemote()).to.be(fakeRemote);
        expect(renderer.isFullScreen()).to.be(true);
        expect(consoleErrorStub.called).to.be(false);
    });

    it('loads @electron/remote from custom electronRemoteRequirePath when configured', () => {
        const customRemotePath = '/custom/path/to/@electron/remote';
        const fakeRemote = {
            getCurrentWindow: () => ({ isFullScreen: () => false }),
        };
        const electronRequire = sinon.stub();
        electronRequire.withArgs(customRemotePath).returns(fakeRemote);
        /** @type {any} */ (electronRequire).resolve = sinon.stub();
        /** @type {any} */ (window).require = electronRequire;
        /** @type {any} */ (window).process = {
            versions: { node: '20.0.0', electron: '45.2.3' },
        };

        const runtimeGame = new gdjs.RuntimeGame(gdjs.createProjectData(), {
            electronRemoteRequirePath: customRemotePath,
        });
        const renderer = runtimeGame.getRenderer();

        expect(renderer.getElectronRemote()).to.be(fakeRemote);
        expect(electronRequire.calledWithExactly(customRemotePath)).to.be(true);
        expect(consoleErrorStub.called).to.be(false);
    });

    it('returns null and logs an error if require("electron") or require("@electron/remote") throws in Electron', () => {
        const electronRequire = sinon.stub().throws(new Error('load failed'));
        /** @type {any} */ (electronRequire).resolve = sinon.stub();
        /** @type {any} */ (window).require = electronRequire;
        /** @type {any} */ (window).process = {
            versions: { node: '20.0.0', electron: '45.2.3' },
        };

        const runtimeGame = gdjs.getPixiRuntimeGame();
        const renderer = runtimeGame.getRenderer();
        // Constructor attempted to load @electron/remote once and logged the failure.
        expect(consoleErrorStub.calledOnce).to.be(true);
        consoleErrorStub.resetHistory();

        expect(renderer.getElectronRemote()).to.be(null);
        expect(consoleErrorStub.calledOnce).to.be(true);
        consoleErrorStub.resetHistory();

        expect(renderer.getElectron()).to.be(null);
        expect(consoleErrorStub.calledOnce).to.be(true);
    });
});
