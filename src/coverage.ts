import type { createMask } from './mask'
import type { Shift } from './tracking'
type Mask = ReturnType<typeof createMask>

// Small local marks must be read at image resolution, even between mesh nodes.
export function localMask(gl: WebGL2RenderingContext, width: number, height: number, unit = 10) {
  const tex = gl.createTexture()
  let active: Mask | undefined,
    revision = -1
  gl.activeTexture(gl.TEXTURE0 + unit)
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8, width, height)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
  gl.activeTexture(gl.TEXTURE0)
  return {
    upload(area: Mask) {
      if (area === active && area.revision === revision) return
      gl.activeTexture(gl.TEXTURE0 + unit)
      gl.bindTexture(gl.TEXTURE_2D, tex)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, width, height, gl.RED, gl.UNSIGNED_BYTE, area.brush)
      gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4)
      gl.activeTexture(gl.TEXTURE0)
      active = area
      revision = area.revision
    },
    dispose() {
      gl.deleteTexture(tex)
    },
  }
}

// Composite two ASCII treatments of the same decoded frame. Allocation is lazy:
// a scene without a painted coverage mask still needs a single pass.
export function coveragePass(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  width: number,
  height: number,
) {
  const w = gl.drawingBufferWidth,
    h = gl.drawingBufferHeight
  const fbo = gl.createFramebuffer()
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
  function allocate(unit: number, name: string, format: number, x: number, y: number) {
    const tex = gl.createTexture()!
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, x, y)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.uniform1i(gl.getUniformLocation(program, name), unit)
    return tex
  }
  gl.useProgram(program)
  const base = allocate(7, 'original', gl.RGBA8, w, h)
  const animated = allocate(8, 'animated', gl.RGBA8, w, h)
  const mask = localMask(gl, width, height, 9)
  gl.uniform1i(gl.getUniformLocation(program, 'area'), 9)
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)
  function draw(
    area: Mask,
    render: (still: boolean, target: WebGLFramebuffer) => void,
    shift: Shift,
  ) {
    mask.upload(area)
    for (const image of [base, animated]) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, image, 0)
      if (!fbo || gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error('Incomplete coverage buffer')
      render(image === base, fbo)
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.useProgram(program)
    gl.uniform3f(
      gl.getUniformLocation(program, 'tracking'),
      shift?.[0] ?? 0,
      shift?.[1] ?? 0,
      shift === null ? 0 : 1,
    )
    gl.viewport(0, 0, w, h)
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  return {
    draw,
    dispose() {
      mask.dispose()
      for (const t of [base, animated]) gl.deleteTexture(t)
      gl.deleteFramebuffer(fbo)
      gl.deleteProgram(program)
    },
  }
}
