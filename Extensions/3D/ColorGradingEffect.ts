namespace gdjs {
  const colorGradingNumberParameters = [
    'contrast',
    'sharpness',
    'vignette',
    'grain',
  ] as const;
  type ColorGradingNumberParameter =
    (typeof colorGradingNumberParameters)[number];
  const isColorGradingNumberParameter = (
    parameterName: string
  ): parameterName is ColorGradingNumberParameter =>
    (colorGradingNumberParameters as readonly string[]).includes(parameterName);

  type ColorGradingColorParameter = 'shadowsColor' | 'highlightsColor';
  const isColorGradingColorParameter = (
    parameterName: string
  ): parameterName is ColorGradingColorParameter =>
    parameterName === 'shadowsColor' || parameterName === 'highlightsColor';

  interface ColorGradingNetworkSyncData {
    c: number;
    sh: number;
    v: number;
    g: number;
    sc: number;
    hc: number;
  }

  const colorGradingShader = {
    name: 'ColorGradingShader',
    uniforms: {
      tDiffuse: { value: null },
      texelSize: { value: null },
      contrast: { value: 0 },
      sharpness: { value: 0 },
      vignette: { value: 0 },
      grain: { value: 0 },
      shadowsTint: { value: null },
      highlightsTint: { value: null },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;

      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 texelSize;
      uniform float contrast;
      uniform float sharpness;
      uniform float vignette;
      uniform float grain;
      uniform vec3 shadowsTint;
      uniform vec3 highlightsTint;
      uniform float time;

      varying vec2 vUv;

      const vec3 LUMINANCE = vec3(0.2126, 0.7152, 0.0722);

      void main() {
        vec4 texel = texture2D(tDiffuse, vUv);
        vec3 color = clamp(texel.rgb, 0.0, 1.0);
        if (sharpness > 0.0) {
          vec3 blurred = 0.25 * (
            texture2D(tDiffuse, vUv + vec2(texelSize.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv - vec2(texelSize.x, 0.0)).rgb +
            texture2D(tDiffuse, vUv + vec2(0.0, texelSize.y)).rgb +
            texture2D(tDiffuse, vUv - vec2(0.0, texelSize.y)).rgb
          );
          vec3 detail = color - clamp(blurred, 0.0, 1.0);
          // Limited, to not draw a halo around objects in front of the sky.
          color = max(color + clamp(detail * sharpness, -0.25 * color, 0.25 * color + 0.02), 0.0);
        }

        // Adjust the colors as they are perceived, rather than as light.
        color = pow(color, vec3(1.0 / 2.2));
        float luminance = dot(color, LUMINANCE);
        color *= mix(shadowsTint, highlightsTint, smoothstep(0.1, 0.75, luminance));
        vec3 contrasted = color * color * (3.0 - 2.0 * color);
        color = mix(color, contrasted, contrast);
        vec2 fromCenter = vUv - 0.5;
        color *= 1.0 - vignette * smoothstep(0.1, 0.75, length(fromCenter) * 1.06);
        if (grain > 0.0) {
          float noise = fract(sin(dot(gl_FragCoord.xy + time, vec2(12.9898, 78.233))) * 43758.5453);
          // Nothing must be added where the layer is transparent.
          color += (noise - 0.5) * grain * 0.15 * texel.a;
        }
        gl_FragColor = vec4(pow(clamp(color, 0.0, 1.0), vec3(2.2)), texel.a);
      }`,
  };

  gdjs.PixiFiltersTools.registerFilterCreator(
    'Scene3D::ColorGrading',
    new (class implements gdjs.PixiFiltersTools.FilterCreator {
      makeFilter(
        target: EffectsTarget,
        effectData: EffectData
      ): gdjs.PixiFiltersTools.Filter {
        if (typeof THREE === 'undefined') {
          return new gdjs.PixiFiltersTools.EmptyFilter();
        }
        return new (class implements gdjs.PixiFiltersTools.Filter {
          shaderPass: THREE_ADDONS.ShaderPass;
          private _isEnabled: boolean = false;
          private _colors = {
            shadowsColor: new THREE.Color(0x808080),
            highlightsColor: new THREE.Color(0x808080),
          };

          constructor() {
            this.shaderPass = new THREE_ADDONS.ShaderPass(colorGradingShader);
            const uniforms = this.shaderPass.uniforms;
            uniforms.texelSize.value = new THREE.Vector2();
            uniforms.shadowsTint.value = new THREE.Vector3(1, 1, 1);
            uniforms.highlightsTint.value = new THREE.Vector3(1, 1, 1);
          }

          isEnabled(target: EffectsTarget): boolean {
            return this._isEnabled;
          }
          setEnabled(target: EffectsTarget, enabled: boolean): boolean {
            if (this._isEnabled === enabled) {
              return true;
            }
            if (enabled) {
              return this.applyEffect(target);
            } else {
              return this.removeEffect(target);
            }
          }
          applyEffect(target: EffectsTarget): boolean {
            if (!(target instanceof gdjs.Layer)) {
              return false;
            }
            target
              .getRenderer()
              .addPostProcessingPass(this.shaderPass, effectData.name);
            this._isEnabled = true;
            return true;
          }
          removeEffect(target: EffectsTarget): boolean {
            if (!(target instanceof gdjs.Layer)) {
              return false;
            }
            target.getRenderer().removePostProcessingPass(this.shaderPass);
            this._isEnabled = false;
            return true;
          }
          updatePreRender(target: gdjs.EffectsTarget): any {
            if (!(target instanceof gdjs.Layer)) {
              return;
            }
            const uniforms = this.shaderPass.uniforms;
            uniforms.texelSize.value.set(
              1 / Math.max(1, target.getWidth()),
              1 / Math.max(1, target.getHeight())
            );
            uniforms.time.value =
              (target
                .getRuntimeScene()
                .getScene()
                .getTimeManager()
                .getTimeFromStart() /
                16) %
              1000;
          }
          updateDoubleParameter(parameterName: string, value: number): void {
            if (isColorGradingNumberParameter(parameterName)) {
              this.shaderPass.uniforms[parameterName].value = value;
            }
          }
          getDoubleParameter(parameterName: string): number {
            if (isColorGradingNumberParameter(parameterName)) {
              return this.shaderPass.uniforms[parameterName].value;
            }
            return 0;
          }
          updateStringParameter(parameterName: string, value: string): void {
            if (isColorGradingColorParameter(parameterName)) {
              this.updateColorParameter(
                parameterName,
                gdjs.rgbOrHexStringToNumber(value)
              );
            }
          }
          updateColorParameter(parameterName: string, value: number): void {
            if (!isColorGradingColorParameter(parameterName)) {
              return;
            }
            this._colors[parameterName].setHex(value);
            // Only the hue is used: any grey changes nothing.
            const red = (value >> 16) & 255;
            const green = (value >> 8) & 255;
            const blue = value & 255;
            const luminance = Math.max(
              1,
              0.2126 * red + 0.7152 * green + 0.0722 * blue
            );
            const tint: THREE.Vector3 =
              this.shaderPass.uniforms[
                parameterName === 'shadowsColor'
                  ? 'shadowsTint'
                  : 'highlightsTint'
              ].value;
            if (red === green && green === blue) {
              tint.set(1, 1, 1);
            } else {
              tint.set(red / luminance, green / luminance, blue / luminance);
            }
          }
          getColorParameter(parameterName: string): number {
            if (isColorGradingColorParameter(parameterName)) {
              return this._colors[parameterName].getHex();
            }
            return 0;
          }
          updateBooleanParameter(parameterName: string, value: boolean): void {}
          getNetworkSyncData(): ColorGradingNetworkSyncData {
            return {
              c: this.getDoubleParameter('contrast'),
              sh: this.getDoubleParameter('sharpness'),
              v: this.getDoubleParameter('vignette'),
              g: this.getDoubleParameter('grain'),
              sc: this.getColorParameter('shadowsColor'),
              hc: this.getColorParameter('highlightsColor'),
            };
          }
          updateFromNetworkSyncData(
            syncData: ColorGradingNetworkSyncData
          ): void {
            this.updateDoubleParameter('contrast', syncData.c);
            this.updateDoubleParameter('sharpness', syncData.sh);
            this.updateDoubleParameter('vignette', syncData.v);
            this.updateDoubleParameter('grain', syncData.g);
            this.updateColorParameter('shadowsColor', syncData.sc);
            this.updateColorParameter('highlightsColor', syncData.hc);
          }
        })();
      }
    })()
  );
}
