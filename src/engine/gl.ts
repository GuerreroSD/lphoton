// Envoltorio mínimo de WebGL2: programas, texturas de render y triángulo de pantalla.

export type GL = WebGL2RenderingContext;

export class Program {
  readonly handle: WebGLProgram;
  private readonly shaders: WebGLShader[];
  private readonly locations = new Map<string, WebGLUniformLocation | null>();
  private linked = false;

  constructor(
    private readonly gl: GL,
    readonly name: string,
    vertex: string,
    fragment: string,
  ) {
    this.handle = gl.createProgram()!;
    this.shaders = [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ].map(([type, source]) => {
      const shader = gl.createShader(type as number)!;
      gl.shaderSource(shader, source as string);
      gl.compileShader(shader);
      gl.attachShader(this.handle, shader);
      return shader;
    });
    gl.linkProgram(this.handle);
  }

  /** Sin bloquear: true cuando el driver terminó de compilar (si puede informarlo). */
  ready(parallel: { COMPLETION_STATUS_KHR: number } | null): boolean {
    if (this.linked) return true;
    if (parallel && !this.gl.getProgramParameter(this.handle, parallel.COMPLETION_STATUS_KHR)) return false;
    this.finish();
    return true;
  }

  private finish() {
    const { gl } = this;
    if (!gl.getProgramParameter(this.handle, gl.LINK_STATUS) && !gl.isContextLost()) {
      const logs = this.shaders.map((s) => gl.getShaderInfoLog(s)).join("\n");
      throw new Error(`[escena] No compiló "${this.name}": ${gl.getProgramInfoLog(this.handle)}\n${logs}`);
    }
    this.shaders.forEach((s) => gl.deleteShader(s));
    this.linked = true;
  }

  use() {
    this.gl.useProgram(this.handle);
  }

  private at(name: string): WebGLUniformLocation | null {
    let loc = this.locations.get(name);
    if (loc === undefined) {
      loc = this.gl.getUniformLocation(this.handle, name);
      this.locations.set(name, loc);
    }
    return loc;
  }

  int(name: string, v: number) {
    this.gl.uniform1i(this.at(name), v);
  }
  float(name: string, v: number) {
    this.gl.uniform1f(this.at(name), v);
  }
  vec2(name: string, x: number, y: number) {
    this.gl.uniform2f(this.at(name), x, y);
  }
  vec3(name: string, v: ArrayLike<number>) {
    this.gl.uniform3f(this.at(name), v[0], v[1], v[2]);
  }
  vec4(name: string, x: number, y: number, z: number, w: number) {
    this.gl.uniform4f(this.at(name), x, y, z, w);
  }
  vec4v(name: string, v: Float32Array) {
    this.gl.uniform4fv(this.at(name), v);
  }
}

export interface Target {
  texture: WebGLTexture;
  framebuffer: WebGLFramebuffer;
  width: number;
  height: number;
}

export function createTarget(gl: GL, width: number, height: number, hdr: boolean): Target {
  const texture = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, hdr ? gl.RGBA16F : gl.RGBA8, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const framebuffer = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0);
  return { texture, framebuffer, width, height };
}

export function deleteTarget(gl: GL, target: Target | null) {
  if (!target) return;
  gl.deleteTexture(target.texture);
  gl.deleteFramebuffer(target.framebuffer);
}

export function bindTexture(gl: GL, unit: number, kind: number, texture: WebGLTexture | null) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(kind, texture);
}
