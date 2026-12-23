const VERTEX_SHADER_SOURCE = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
  v_uv = vec2(a_pos.x * 0.5 + 0.5, 0.5 - a_pos.y * 0.5);
}
`;

// Side-by-side packed alpha: left half holds premultiplied RGB, right half holds the alpha mask.
const FRAGMENT_SHADER_SOURCE = `
precision mediump float;
uniform sampler2D u_tex;
uniform float u_halfTexel;
varying vec2 v_uv;
void main() {
  float x = clamp(v_uv.x * 0.5, u_halfTexel, 0.5 - u_halfTexel);
  vec3 rgb = texture2D(u_tex, vec2(x, v_uv.y)).rgb;
  float alpha = texture2D(u_tex, vec2(x + 0.5, v_uv.y)).r;
  float a = clamp((alpha - 0.02) / 0.96, 0.0, 1.0);
  gl_FragColor = vec4(min(rgb, vec3(a)), a);
}
`;

const CONTEXT_ATTRIBUTES: WebGLContextAttributes = {
  alpha: true,
  antialias: false,
  depth: false,
  stencil: false,
  premultipliedAlpha: true,
  preserveDrawingBuffer: true,
  powerPreference: "low-power",
};

interface GlResources {
  readonly gl: WebGLRenderingContext | WebGL2RenderingContext;
  readonly program: WebGLProgram;
  readonly buffer: WebGLBuffer;
  readonly texture: WebGLTexture;
  readonly halfTexelLocation: WebGLUniformLocation | null;
}

function compileShader(
  gl: WebGLRenderingContext | WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader);
    return null;
  }
  return shader;
}

function initResources(canvas: HTMLCanvasElement): GlResources | null {
  const gl =
    canvas.getContext("webgl2", CONTEXT_ATTRIBUTES) ??
    canvas.getContext("webgl", CONTEXT_ATTRIBUTES);
  if (!gl) return null;

  const vertexShader = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER_SOURCE);
  const fragmentShader = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER_SOURCE);
  if (!vertexShader || !fragmentShader) {
    if (vertexShader) gl.deleteShader(vertexShader);
    if (fragmentShader) gl.deleteShader(fragmentShader);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertexShader);
    gl.deleteShader(fragmentShader);
    return null;
  }
  gl.attachShader(program, vertexShader);
  gl.attachShader(program, fragmentShader);
  gl.linkProgram(program);
  gl.deleteShader(vertexShader);
  gl.deleteShader(fragmentShader);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  const texture = gl.createTexture();
  if (!buffer || !texture) {
    if (buffer) gl.deleteBuffer(buffer);
    if (texture) gl.deleteTexture(texture);
    gl.deleteProgram(program);
    return null;
  }

  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const posLocation = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(posLocation);
  gl.vertexAttribPointer(posLocation, 2, gl.FLOAT, false, 0, 0);

  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, "u_tex"), 0);
  gl.disable(gl.BLEND);

  return {
    gl,
    program,
    buffer,
    texture,
    halfTexelLocation: gl.getUniformLocation(program, "u_halfTexel"),
  };
}

export interface PackedAlphaRenderer {
  draw: (video: HTMLVideoElement) => boolean;
  isContextLost: () => boolean;
  dispose: () => void;
}

export interface PackedAlphaRendererCallbacks {
  readonly onLost?: () => void;
  readonly onRestored?: () => void;
}

export function createPackedAlphaRenderer(
  canvas: HTMLCanvasElement,
  callbacks?: PackedAlphaRendererCallbacks,
): PackedAlphaRenderer | null {
  let resources = initResources(canvas);
  if (!resources) return null;

  const onContextLost = (event: Event) => {
    event.preventDefault();
    resources = null;
    callbacks?.onLost?.();
  };
  const onContextRestored = () => {
    resources = initResources(canvas);
    if (resources) callbacks?.onRestored?.();
  };
  canvas.addEventListener("webglcontextlost", onContextLost);
  canvas.addEventListener("webglcontextrestored", onContextRestored);

  return {
    isContextLost() {
      return !resources || resources.gl.isContextLost();
    },
    draw(video) {
      if (!resources || video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) return false;
      const sourceWidth = video.videoWidth;
      const sourceHeight = video.videoHeight;
      const frameWidth = sourceWidth >> 1;
      if (frameWidth <= 0 || sourceHeight <= 0) return false;

      const { gl, texture, halfTexelLocation } = resources;
      if (gl.isContextLost()) return false;

      if (canvas.width !== frameWidth || canvas.height !== sourceHeight) {
        canvas.width = frameWidth;
        canvas.height = sourceHeight;
      }

      gl.viewport(0, 0, frameWidth, sourceHeight);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      gl.uniform1f(halfTexelLocation, 0.5 / sourceWidth);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      return true;
    },
    dispose() {
      canvas.removeEventListener("webglcontextlost", onContextLost);
      canvas.removeEventListener("webglcontextrestored", onContextRestored);
      if (!resources) return;
      const { gl, program, buffer, texture } = resources;
      resources = null;
      if (!gl.isContextLost()) {
        gl.deleteTexture(texture);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        // React Strict Mode replays effects on the same canvas. Losing its context would break the next draw.
        if (!canvas.isConnected) gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    },
  };
}
