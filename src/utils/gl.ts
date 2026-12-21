import { parseHexRgb } from './helpers.ts';
import { FRAGMENT_SHADER_SOURCE, VERTEX_SHADER_SOURCE } from './palette-shaders.ts';

const CLEAR_COLOR: readonly [number, number, number, number] = [
  0x1c / 255,
  0x1c / 255,
  0x1e / 255,
  1,
];
const MAX_COLORS = 8;

// Exact common period (in seconds) of the shader's 1.0x, 0.8x, and 0.6x cycles at 0.05 rad/s,
// keeping u_time well within FP16 (mediump) range on long-lived mobile tabs.
export const TIME_WRAP_SECONDS = 200 * Math.PI;

interface GLUniforms {
  readonly time: WebGLUniformLocation | null;
  readonly colorCount: WebGLUniformLocation | null;
  readonly colors: WebGLUniformLocation | null;
  readonly parallax: WebGLUniformLocation | null;
}

export interface GLHandle {
  readonly canvas: HTMLCanvasElement;
  readonly gl: WebGLRenderingContext;
  updatePaletteColors(hexColors?: readonly string[]): void;
  destroy(): void;
}

export function wrapShaderTime(timestampMs: number): number {
  const seconds = timestampMs * 0.001;
  return ((seconds % TIME_WRAP_SECONDS) + TIME_WRAP_SECONDS) % TIME_WRAP_SECONDS;
}

function setCanvasHidden(canvas: HTMLCanvasElement, hidden: boolean): void {
  if (canvas.classList) {
    canvas.classList.toggle('is-hidden', hidden);
  }
}

function resizeCanvas(canvas: HTMLCanvasElement): void {
  const dpr = Math.min(
    window.devicePixelRatio || 1,
    2,
    Math.sqrt(2500000 / Math.max(1, window.innerWidth * window.innerHeight))
  );
  const displayWidth = Math.floor(window.innerWidth * dpr);
  const displayHeight = Math.floor(window.innerHeight * dpr);

  if (canvas.width !== displayWidth || canvas.height !== displayHeight) {
    canvas.width = displayWidth;
    canvas.height = displayHeight;
  }
}

function createShader(gl: WebGLRenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) {
    throw new Error('Failed to create WebGL shader');
  }

  gl.shaderSource(shader, source);
  gl.compileShader(shader);

  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(shader);
    gl.deleteShader(shader);
    throw new Error(`Shader compile failed: ${info ?? 'unknown error'}`);
  }

  return shader;
}

function createProgram(
  gl: WebGLRenderingContext,
  vertexSource: string,
  fragmentSource: string
): WebGLProgram {
  const vertexShader = createShader(gl, gl.VERTEX_SHADER, vertexSource);
  let fragmentShader: WebGLShader;
  try {
    fragmentShader = createShader(gl, gl.FRAGMENT_SHADER, fragmentSource);
  } catch (error) {
    gl.deleteShader(vertexShader);
    throw error;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    throw new Error('Failed to create WebGL program');
  }

  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const info = gl.getProgramInfoLog(program);
    gl.deleteProgram(program);
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    throw new Error(`Program link failed: ${info ?? 'unknown error'}`);
  }

  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);
  return program;
}

function hexToNormalizedRgb(hex: string): readonly [number, number, number] {
  const [r, g, b] = parseHexRgb(hex);
  return [r / 255, g / 255, b / 255];
}

export function initGL(): GLHandle | null {
  const canvasEl = document.getElementById('glCanvas');
  if (!canvasEl || !('getContext' in canvasEl) || typeof canvasEl.getContext !== 'function') {
    return null;
  }
  const canvas = canvasEl as HTMLCanvasElement;
  const maybeGl = canvas.getContext('webgl', { powerPreference: 'default' });
  if (!maybeGl) return null;
  const gl: WebGLRenderingContext = maybeGl;

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  const isReducedMotion = (): boolean => Boolean(motionQuery?.matches);

  let program: WebGLProgram | null = null;
  let positionBuffer: WebGLBuffer | null = null;
  let uniforms: GLUniforms | null = null;
  let frameId = 0;
  let lost = false;
  let destroyed = false;
  const colorBuffer = new Float32Array(MAX_COLORS * 3);
  let colorCount = 0;

  function release(): void {
    if (positionBuffer) gl.deleteBuffer(positionBuffer);
    if (program) gl.deleteProgram(program);
    positionBuffer = null;
    program = null;
    uniforms = null;
  }

  function drawFrame(timeSeconds: number): void {
    if (destroyed || lost || !program || !uniforms) return;
    gl.uniform1f(uniforms.time, timeSeconds);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function uploadColors(): void {
    if (!program || !uniforms || lost || destroyed) return;
    gl.useProgram(program);
    gl.uniform1i(uniforms.colorCount, colorCount);
    gl.uniform3fv(uniforms.colors, colorBuffer);
    gl.uniform1f(uniforms.parallax, Math.min(0.6, (colorCount / MAX_COLORS) * 0.5));
  }

  function initialize(): boolean {
    try {
      program = createProgram(gl, VERTEX_SHADER_SOURCE, FRAGMENT_SHADER_SOURCE);
      gl.useProgram(program);

      positionBuffer = gl.createBuffer();
      if (!positionBuffer) {
        throw new Error('Failed to create WebGL position buffer');
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, positionBuffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

      const position = gl.getAttribLocation(program, 'a_position');
      if (position < 0) {
        throw new Error('Missing shader attribute a_position');
      }
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);

      uniforms = {
        time: gl.getUniformLocation(program, 'u_time'),
        colorCount: gl.getUniformLocation(program, 'u_colorCount'),
        colors: gl.getUniformLocation(program, 'u_colors'),
        parallax: gl.getUniformLocation(program, 'u_parallax'),
      };

      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.clearColor(CLEAR_COLOR[0], CLEAR_COLOR[1], CLEAR_COLOR[2], CLEAR_COLOR[3]);
      resizeCanvas(canvas);
      gl.viewport(0, 0, canvas.width, canvas.height);
      uploadColors();
      setCanvasHidden(canvas, false);
      return true;
    } catch (error) {
      release();
      setCanvasHidden(canvas, true);
      console.warn('Background animation unavailable', error);
      return false;
    }
  }

  function updatePaletteColors(hexColors: readonly string[] = []): void {
    const limited = hexColors.slice(0, MAX_COLORS);
    colorBuffer.fill(0);
    colorCount = limited.length;
    limited.forEach((hex, index) => colorBuffer.set(hexToNormalizedRgb(hex), index * 3));
    uploadColors();
    if (isReducedMotion()) {
      drawFrame(0);
    }
  }

  function render(timestamp: number): void {
    frameId = 0;
    if (destroyed || lost || !program || document.hidden) return;
    drawFrame(wrapShaderTime(timestamp));
    if (!isReducedMotion()) {
      frameId = requestAnimationFrame(render);
    }
  }

  function stop(): void {
    cancelAnimationFrame(frameId);
    frameId = 0;
  }

  function start(): void {
    if (destroyed || lost || !program || document.hidden) return;
    if (isReducedMotion()) {
      stop();
      drawFrame(0);
      return;
    }
    if (!frameId) frameId = requestAnimationFrame(render);
  }

  function handleResize(): void {
    if (destroyed || lost || !program) return;
    resizeCanvas(canvas);
    gl.viewport(0, 0, canvas.width, canvas.height);
    if (isReducedMotion()) {
      drawFrame(0);
    }
  }

  function visibility(): void {
    if (document.hidden) {
      stop();
    } else {
      start();
    }
  }

  function handleMotionChange(): void {
    start();
  }

  function contextLost(event: Event): void {
    event.preventDefault();
    lost = true;
    stop();
    setCanvasHidden(canvas, true);
  }

  function contextRestored(): void {
    if (destroyed) return;
    lost = false;
    if (initialize()) start();
  }

  if (!initialize()) return null;

  updatePaletteColors(['#1c1c1e']);
  window.addEventListener('resize', handleResize, { passive: true });
  document.addEventListener('visibilitychange', visibility);
  canvas.addEventListener('webglcontextlost', contextLost);
  canvas.addEventListener('webglcontextrestored', contextRestored);
  motionQuery?.addEventListener?.('change', handleMotionChange);
  start();

  return {
    canvas,
    gl,
    updatePaletteColors,
    destroy(): void {
      destroyed = true;
      stop();
      window.removeEventListener('resize', handleResize);
      document.removeEventListener('visibilitychange', visibility);
      canvas.removeEventListener('webglcontextlost', contextLost);
      canvas.removeEventListener('webglcontextrestored', contextRestored);
      motionQuery?.removeEventListener?.('change', handleMotionChange);
      release();
    },
  };
}
