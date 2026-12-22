/* The landing page keeps the site's existing account, language and referral logic. */
const video = document.querySelector('#clipPanel video')
const demo = document.getElementById('clipPanel')
const offers = document.getElementById('offersPanel')
const clipStatus = demo.querySelector('.clipStatus')
const clipBar = demo.querySelector('.clipNav')
const clips = ['default', 'real-person', 'anime', 'otome-character']
const clipLabels = ['默认效果', '真人', '动漫', '乙女角色']
let clipIndex = 0
function showClip(index) {
  clipIndex = index
  clipStatus.textContent = ''
  Array.from(clipBar.children).forEach((btn, i) => btn.setAttribute('aria-current',String(i === index)))
  video.src = './assets/' + clips[index] + '.webm'
  video.play().catch(e => {
    if (e.name === 'NotAllowedError') clipStatus.textContent = '点击播放开始观看'
  })
}
clipLabels.forEach((label, i) => {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = label
  b.onclick = () => showClip(i)
  clipBar.append(b)
})
video.onended = () => { if (demo.open) showClip((clipIndex + 1) % clips.length) }
video.onerror = () => { if (demo.open) clipStatus.textContent = '视频暂时无法加载，点击圆点重试' }
for (const btn of document.querySelectorAll('.playSample')) {
  btn.onclick = () => { demo.showModal(); showClip(Number(btn.dataset.clip)) }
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
