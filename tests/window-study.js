(() => {
  // Instrument the last WebGL pass only in a disposable replay WebView.
  const canvas = document.querySelector('.renderSlot canvas')
  const gl = canvas.getContext('webgl2')
  const frames = []
  let changes = 0
  if (gl) {
    const draw = gl.drawArrays.bind(gl)
    gl.drawArrays = (...args) => {
      const result = draw(...args)
      frames.push(performance.now())
      return result
    }
  }
  document.addEventListener('visibilitychange',()=>changes++)
  const click = selector => {
    frames.length = 0
    document.querySelector(selector).click()
    return true
  }
  window.study = {
    select: tab => click('[data-do="tab"][data-v="'+tab+'"]'),
    key: n => click('.mapPick[data-v="'+n+'"]'),
    animate() {
      const mode = document.querySelector('select[data-field=light]')
      mode.value = 'breathing'
      mode.dispatchEvent(new Event('change',{bubbles:true}))
      frames.length = 0
      return true
    },
    take() {
      return {frames:frames.splice(0),hidden:document.hidden,changes}
    }
  }
  return {webgl:!!gl,hidden:document.hidden,reduced:matchMedia('(prefers-reduced-motion: reduce)').matches}
})()
