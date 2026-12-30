import type { GameContext } from './types'

export interface PartyBackdropTheme {
  bgA: [number, number, number]
  bgB: [number, number, number]
  accent: [number, number, number]
}

const DEFAULT_THEME: PartyBackdropTheme = {
  bgA: [0.09, 0.08, 0.22],
  bgB: [0.22, 0.09, 0.36],
  accent: [0.16, 0.72, 0.92],
}

const VERT_SRC = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`

const FRAG_SRC = `#version 300 es
precision mediump float;
in vec2 v_uv;
out vec4 outColor;
uniform float u_time;
uniform vec2 u_res;
uniform vec3 u_bgA;
uniform vec3 u_bgB;
uniform vec3 u_accent;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void main() {
  vec2 uv = v_uv;
  float aspect = u_res.x / max(u_res.y, 1.0);
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);

  float wave1 = sin(p.x * 3.2 + u_time * 0.9) * cos(p.y * 2.4 - u_time * 0.65);
  float wave2 = sin((p.x + p.y) * 4.5 - u_time * 1.15);
  float mixVal = clamp(0.5 + 0.35 * wave1 + 0.15 * wave2, 0.0, 1.0);
  vec3 col = mix(u_bgA, u_bgB, mixVal);

  // 兩道柔和流動光暈，確保畫面每幀持續平滑變化且不干擾前景文字可讀性
  vec2 orb1 = vec2(sin(u_time * 0.55) * 0.48, cos(u_time * 0.42) * 0.24);
  vec2 orb2 = vec2(cos(u_time * 0.48 + 2.0) * 0.55, sin(u_time * 0.36 + 1.1) * 0.28);
  float g1 = exp(-dot(p - orb1, p - orb1) * 5.2);
  float g2 = exp(-dot(p - orb2, p - orb2) * 6.0);
  col += u_accent * (g1 * 0.34 + g2 * 0.24);

  // 細微星點緩慢上飄
  vec2 starUv = uv * vec2(18.0 * aspect, 18.0) + vec2(0.0, -u_time * 0.35);
  vec2 cell = floor(starUv);
  vec2 local = fract(starUv) - 0.5;
  float rnd = hash(cell);
  if (rnd > 0.78) {
    float twinkle = 0.55 + 0.45 * sin(u_time * 3.0 + rnd * 40.0);
    float d = length(local);
    float spark = smoothstep(0.14, 0.0, d) * twinkle;
    col += mix(u_accent, vec3(1.0, 0.96, 0.85), 0.5) * spark * 0.6;
  }

  // 柔和暗角讓前景玻璃擬態 UI 更突出
  float vig = smoothstep(1.15, 0.25, length(p));
  col *= (0.72 + 0.28 * vig);

  outColor = vec4(col, 1.0);
}`

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type)
  if (!shader) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/**
 * 掛載輕量 60fps WebGL2 動態派對舞台背景於 ctx.stage 最底層（z-index: 0）。
 * 桌遊／文字／問答類 DOM 遊戲皆可共用，在無 WebGL 環境（如 jsdom）會安全退場不拋錯。
 */
export function mountPartyBackdrop(
  ctx: GameContext,
  theme: Partial<PartyBackdropTheme> = {},
): { canvas: HTMLCanvasElement; destroy: () => void } {
  const colors: PartyBackdropTheme = {
    bgA: theme.bgA ?? DEFAULT_THEME.bgA,
    bgB: theme.bgB ?? DEFAULT_THEME.bgB,
    accent: theme.accent ?? DEFAULT_THEME.accent,
  }
  const canvas = document.createElement('canvas')
  canvas.width = 960
  canvas.height = 540
  canvas.dataset.renderEngine = 'webgl'
  canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:0;pointer-events:none;display:block;'
  ctx.stage.appendChild(canvas)

  let destroyed = false
  let gl: WebGL2RenderingContext | null = null
  let program: WebGLProgram | null = null
  let vbo: WebGLBuffer | null = null
  let vs: WebGLShader | null = null
  let fs: WebGLShader | null = null

  try {
    gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: true })
  } catch {
    gl = null
  }

  if (gl) {
    vs = compileShader(gl, gl.VERTEX_SHADER, VERT_SRC)
    fs = compileShader(gl, gl.FRAGMENT_SHADER, FRAG_SRC)
    if (vs && fs) {
      program = gl.createProgram()
      if (program) {
        gl.attachShader(program, vs)
        gl.attachShader(program, fs)
        gl.linkProgram(program)
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
          gl.deleteProgram(program)
          program = null
        }
      }
    }
    if (program) {
      vbo = gl.createBuffer()
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
      const posLoc = gl.getAttribLocation(program, 'a_pos')
      gl.enableVertexAttribArray(posLoc)
      gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0)

      const uTime = gl.getUniformLocation(program, 'u_time')
      const uRes = gl.getUniformLocation(program, 'u_res')
      const uBgA = gl.getUniformLocation(program, 'u_bgA')
      const uBgB = gl.getUniformLocation(program, 'u_bgB')
      const uAccent = gl.getUniformLocation(program, 'u_accent')
      gl.useProgram(program)
      gl.uniform3fv(uBgA, colors.bgA)
      gl.uniform3fv(uBgB, colors.bgB)
      gl.uniform3fv(uAccent, colors.accent)

      const render = (t: number) => {
        if (destroyed || !gl || !program || gl.isContextLost()) return
        gl.viewport(0, 0, canvas.width, canvas.height)
        gl.useProgram(program)
        gl.uniform1f(uTime, t * 0.001)
        gl.uniform2f(uRes, canvas.width, canvas.height)
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
        ctx.requestFrame(render)
      }
      render(0)
    }
  }

  return {
    canvas,
    destroy() {
      if (destroyed) return
      destroyed = true
      if (gl && !gl.isContextLost()) {
        if (vbo) gl.deleteBuffer(vbo)
        if (vs) gl.deleteShader(vs)
        if (fs) gl.deleteShader(fs)
        if (program) gl.deleteProgram(program)
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      }
      gl = null
      program = null
      vbo = null
      vs = null
      fs = null
      canvas.remove()
    },
  }
}
