/* The landing page keeps the site's existing account, language and referral logic. */
const video = document.querySelector('#clipPanel video')
const demo = document.getElementById('clipPanel')
const offers = document.getElementById('offersPanel')
const clipStatus = demo.querySelector('.clipStatus')
const clipBar = demo.querySelector('.clipNav')
const demoLists = {
  Classic: [
    ['默认效果','default.webm'],
    ['真人','real-person.webm'],
    ['动漫','anime.webm'],
    ['乙女角色','otome-character.webm']
  ],
  Ultra: [
    ['01','ultra-1-ef78c9fd.mp4','ultra-1-ef78c9fd-avc.mp4'],
    ['02','ultra-2-dd9f5ab2.mp4','ultra-2-dd9f5ab2-avc.mp4'],
    ['03','ultra-3-856c0aa8.mp4','ultra-3-856c0aa8-avc.mp4'],
    ['04','ultra-4-5f3db960.mp4','ultra-4-5f3db960-avc.mp4']
  ]
}
let clips = demoLists.Classic
let clipIndex = 0
let playRequest = 0
function showClip(index) {
  clipIndex = index
  clipStatus.textContent = ''
  Array.from(clipBar.children).forEach((btn, i) => btn.setAttribute('aria-current',String(i === index)))
  const [,original,compat] = clips[index]
  function loadClip(file) {
    const request = ++playRequest
    function unavailable() {
      if (!demo.open || request !== playRequest) return
      if (compat && file !== compat) return loadClip(compat)
      clipStatus.textContent = '视频暂时无法加载，请重新选择片段'
    }
    video.onerror = unavailable
    video.onloadedmetadata = () => { if (!video.videoWidth) unavailable() }
    video.src = './assets/' + file
    video.play().catch(e => {
      if (request !== playRequest || !demo.open || e.name === 'AbortError') return
      if (e.name === 'NotAllowedError') clipStatus.textContent = '点击播放开始观看'
      else unavailable()
    })
  }
  const hevc = compat && video.canPlayType('video/mp4; codecs="hvc1.1.6.L93.B0"')
  loadClip(!compat || hevc ? original : compat)
}
video.onended = () => { if (demo.open) showClip((clipIndex + 1) % clips.length) }
for (const btn of document.querySelectorAll('.playSample')) {
  btn.onclick = () => {
    const edition = btn.closest('[data-edition]').dataset.edition
    clips = demoLists[edition]
    demo.dataset.series = edition
    clipBar.replaceChildren(...clips.map(([label], i) => {
      const b = document.createElement('button')
      b.type = 'button'
      b.textContent = label
      if (edition === 'Ultra') b.setAttribute('aria-label', 'Ultra ' + label)
      b.onclick = () => showClip(i)
      return b
    }))
    demo.showModal()
    showClip(0)
  }
}
document.querySelector('#showPerks').onclick = () => offers.showModal()
for (const dialog of [demo, offers]) {
  dialog.querySelector('.closeLanding').onclick = () => dialog.close()
  dialog.onclick = event => {
    const box = dialog.getBoundingClientRect()
    if (event.target === dialog && (event.clientX < box.left || event.clientX >= box.right ||
        event.clientY < box.top || event.clientY >= box.bottom)) dialog.close()
  }
}
demo.onclose = () => {
  if (demo.open) return
  ++playRequest
  video.onerror = video.onloadedmetadata = null
  video.pause()
  video.removeAttribute('src')
  video.load()
}
const localPreview = location.protocol === 'file:' || ['127.0.0.1','localhost'].includes(location.hostname)
if (location.protocol === 'file:') {
  document.getElementById('download-classic').href = '../../1.0/AI-live-cam-1.2.57-x64.exe'
  document.getElementById('download-ultra').href = '../../2.0/AI-live-cam-2.0-HD-2.0.10-Relay-x64.exe'
}

function updateEditionText(locale) {
  const strings = window.editionLocales[locale] || window.editionLocales.en
  document.querySelectorAll('.editionLabel[data-label]').forEach(el => {
    el.textContent = strings[el.dataset.label]
  })
  document.querySelectorAll('[data-download]').forEach(el => {
    el.textContent = strings.download.replace('{name}', el.dataset.download)
  })
  document.querySelectorAll('.editionPrice').forEach(el => {
    const [first,last] = strings.price.split('{amount}')
    const digits = document.createElement('b')
    digits.textContent = el.dataset.amount
    el.replaceChildren()
    if (first.trim()) {
      const prefix = document.createElement('span')
      prefix.textContent = first.trim()
      el.append(prefix)
    }
    el.append(digits)
    if (last.trim()) {
      const suffix = document.createElement('span')
      suffix.className = 'suffix'
      suffix.textContent = last.trim()
      el.append(suffix)
    }
  })
  const rtl = ['ar','he','fa','ur'].includes(locale)
  for (const el of document.querySelectorAll('.editionPrice, .balanceNote, .heroTags, .editionHero h1'))
    el.dir = rtl ? 'rtl' : 'ltr'
  for (const btn of document.querySelectorAll('.playSample')) {
    const label = strings.play + ' · ' + btn.closest('article').dataset.edition
    btn.setAttribute('aria-label',label)
    btn.title = label
  }
  const picker = document.getElementById('languagePicker')
  picker.setAttribute('aria-label',strings.language)
  const search = document.getElementById('languageSearch')
  search.placeholder = strings.search
  search.setAttribute('aria-label',strings.search)
  document.querySelector('#chooseLanguage button').setAttribute('aria-label',strings.close)
  fitEditionLabels()
}
function fitEditionLabels() {
  // Fit translated labels to their own space, independent of the viewport.
  const entries=[]
  for (const frame of document.querySelectorAll('.editionFrame')) {
    for (const [selector,width] of [['.chargeMode',.45],['.editionPrice',.46],['.downloadEdit',1],['.newEdition',.19],['.editionKind',.20]]) {
      const node=frame.querySelector(selector)
      if(!node || !node.textContent.trim())continue
      node.classList.remove('narrowLabel')
      node.style.removeProperty('font-size')
      entries.push({frame,node,width,selector})
    }
  }
  const adjustments=[]
  for (const {frame,node,width,selector} of entries) {
    const size=parseFloat(getComputedStyle(node).fontSize)
    if(selector==='.downloadEdit'){
      const txt=node.querySelector('span')
      const available=node.clientWidth - node.querySelector('svg').getBoundingClientRect().width - frame.clientWidth*.054
      if (txt.scrollWidth>available) adjustments.push([node,size*available/txt.scrollWidth*.98])
    } else {
      const available=frame.clientWidth*width
      const digits=node.querySelector('b')?.offsetWidth || 0
      if(node.scrollWidth>available)adjustments.push([node,size*(available-digits)/(node.scrollWidth-digits)*.98])
    }
  }
  for(const [node,px] of adjustments){
    if(node.matches('.editionKind') && px<10) node.classList.add('narrowLabel')
    else node.style.fontSize=px+'px'
  }
}
document.fonts.ready.then(fitEditionLabels)
let fitFrame=0
window.addEventListener('resize',()=>{cancelAnimationFrame(fitFrame);fitFrame=requestAnimationFrame(fitEditionLabels)})
