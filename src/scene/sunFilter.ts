// How the sun's shadow map is read. three.js lets the graphics processor compare depths as it
// samples (`PCFShadowMap`). Where that comparison answers wrongly the whole map reads as shade: a
// dark square on the slab, and no shadow under the paper. So it is asked once, when the renderer
// is made. If it fails, the shaders compare the depths themselves over the same samples, and the
// shadow keeps its soft edge. `?shadow=basic` in the address chooses that way anywhere.
import { BasicShadowMap, ShaderChunk, type WebGLRenderer } from 'three';

const VERTEX = `#version 300 es
void main() {
  vec2 v = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(v * 2.0 - 1.0, 0.0, 1.0);
}`;

/** Red: a point nearer than the stored depth, which is lit. Green: one beyond it, in shade. */
const FRAGMENT = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
uniform sampler2DShadow map;
out vec4 color;
void main() {
  color = vec4(texture(map, vec3(0.5, 0.5, 0.25)), texture(map, vec3(0.5, 0.5, 0.75)), 0.0, 1.0);
}`;

/**
 * Whether the graphics processor compares depths rightly: a small depth texture like the shadow
 * map's, cleared to 0.5 and read on either side of it. Leaves the context's state changed.
 */
function comparesDepths(gl: WebGL2RenderingContext): boolean {
  const program = gl.createProgram();
  const shaders = [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ].map(([type, source]) => {
    const shader = gl.createShader(type as number)!;
    gl.shaderSource(shader, source as string);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
    return shader;
  });
  gl.linkProgram(program);

  const texture = (format: number, layout: number, type: number, filter: number) => {
    const made = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, made);
    gl.texImage2D(gl.TEXTURE_2D, 0, format, 4, 4, 0, layout, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    return made;
  };
  const frame = (color: WebGLTexture, depth: WebGLTexture | null) => {
    const made = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, made);
    const attach = (at: number, to: WebGLTexture | null) =>
      gl.framebufferTexture2D(gl.FRAMEBUFFER, at, gl.TEXTURE_2D, to, 0);
    attach(gl.COLOR_ATTACHMENT0, color);
    attach(gl.DEPTH_ATTACHMENT, depth);
    return made;
  };

  gl.activeTexture(gl.TEXTURE0);
  const mapColor = texture(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
  const answerColor = texture(gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
  const depth = texture(gl.DEPTH_COMPONENT24, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);

  const map = frame(mapColor, depth);
  gl.disable(gl.SCISSOR_TEST);
  gl.depthMask(true);
  gl.clearDepth(0.5);
  gl.clear(gl.DEPTH_BUFFER_BIT);

  const answer = frame(answerColor, null);
  gl.viewport(0, 0, 4, 4);
  for (const test of [gl.DEPTH_TEST, gl.STENCIL_TEST, gl.BLEND, gl.CULL_FACE]) gl.disable(test);
  gl.colorMask(true, true, true, true);
  gl.bindVertexArray(null);
  gl.useProgram(program);
  gl.uniform1i(gl.getUniformLocation(program, 'map'), 0);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const pixel = new Uint8Array(4);
  gl.readPixels(1, 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);

  for (const made of [map, answer]) gl.deleteFramebuffer(made);
  for (const made of [mapColor, answerColor, depth]) gl.deleteTexture(made);
  for (const made of shaders) gl.deleteShader(made);
  gl.deleteProgram(program);
  return pixel[0]! > 127 && pixel[1]! < 128;
}

/**
 * What three's `PCFShadowMap` does, with the comparison written out: five samples on a disc of
 * `radius` texels, turned from pixel to pixel, each the blend of the four texels round it.
 */
const SOFT_PARS = /* glsl */ `
  float litTexel( sampler2D map, ivec2 at, float z ) {
    return step( z, texelFetch( map, clamp( at, ivec2( 0 ), textureSize( map, 0 ) - 1 ), 0 ).r );
  }

  float litShare( sampler2D map, vec2 size, float radius, vec3 coord ) {
    float phi = fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) * PI2;
    float lit = 0.0;
    for ( int i = 0; i < 5; i ++ ) {
      float theta = float( i ) * 2.399963229728653 + phi;
      vec2 at = coord.xy * size - 0.5 + vec2( cos( theta ), sin( theta ) ) * sqrt( ( float( i ) + 0.5 ) / 5.0 ) * radius;
      ivec2 low = ivec2( floor( at ) );
      vec2 part = fract( at );
      lit += mix(
        mix( litTexel( map, low, coord.z ), litTexel( map, low + ivec2( 1, 0 ), coord.z ), part.x ),
        mix( litTexel( map, low + ivec2( 0, 1 ), coord.z ), litTexel( map, low + ivec2( 1, 1 ), coord.z ), part.x ),
        part.y
      );
    }
    return lit * 0.2;
  }
`;

const ONE_SAMPLE = 'shadow = step( shadowCoord.z, depth );';

/** Every lit material reads the shadow through this chunk, so the change is made in one place. */
function softenBasicShadows(): void {
  const chunk = ShaderChunk.shadowmap_pars_fragment;
  if (chunk.includes(SOFT_PARS)) return;
  const read = 'shadow = litShare( shadowMap, shadowMapSize, shadowRadius, shadowCoord.xyz );';
  ShaderChunk.shadowmap_pars_fragment = SOFT_PARS + chunk.replace(ONE_SAMPLE, read);
}

/** Call once on a new renderer, before it draws. */
export function chooseSunFilter(renderer: WebGLRenderer): void {
  if (new URLSearchParams(location.search).get('shadow') !== 'basic') {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    let compares = false;
    try {
      compares = comparesDepths(gl);
    } catch {
      // Nothing here stands inside the scene's error boundary. If only this draw fails, the shaders
      // compare; if the renderer fails, the first frame throws too, where the page can say so.
    }
    renderer.resetState();
    // A context lost by now answers nothing; it is no reason to change the shadow.
    if (compares || gl.isContextLost()) return;
  }
  softenBasicShadows();
  renderer.shadowMap.type = BasicShadowMap;
}
