/* Public catalog. Eligibility and the final order amount always come from checkout. */
;(() => {
  const dialog = document.getElementById('planPrices')
  const box = dialog.querySelector('.priceBox')
  const cards = Array.from(document.querySelectorAll('article.edition'), el => ({
    el, name: el.dataset.edition, id: el.dataset.edition.toLowerCase(),
    button: el.querySelector('.see-price'), items: null, request: null, error: false
  }))
  let current = null
  let locale = 'en', t = window.planLocales.en, labels = window.editionLocales.en
  const cn = () => locale.startsWith('zh')
  const fmt = (value, digits = 0) => value.toLocaleString('en-US', {
    minimumFractionDigits: digits, maximumFractionDigits: 4
  })
  const offer = (format, rate) => format.replace('{n}', cn() ? rate / 10 : 100 - rate)
  function duration(seconds) {
    const hours = Math.floor(seconds / 3600), minutes = seconds / 60 % 60
    return [hours && hours + ' ' + t.hour, minutes && minutes + ' ' + t.minute].filter(Boolean).join(' ')
  }
  function fit(card) {
    const b = card.button
    b.style.setProperty('--fit', Math.min(1, b.parentNode.clientWidth * .49 / (b.offsetWidth || 1)))
  }
  function updateButton(card) {
    const button = card.button
    const start = button.querySelector('.start')
    start.replaceChildren()
    if (card.items) {
      const lowest = Math.min(...card.items.map(item => item.usdt))
      const [prefix, suffix] = labels.price.split('{amount}')
      for (const [tag, text] of [['span', prefix], ['b', fmt(lowest)], ['span', suffix]]) {
        if (!text?.trim()) continue
        const node = document.createElement(tag)
        node.textContent = text.trim()
        start.append(node)
      }
    }
    button.querySelector('.callout span').textContent = t.view
    button.setAttribute('aria-label', [card.name, t.view, start.innerText].join(' ').trim())
    fit(card)
  }
  function table(card) {
    if (card.error) return `<div class="priceStatus" role="alert">${t.unavailable}<button class="retryPrice" type="button">${t.retry}</button></div>`
    if (!card.items) return `<div class="priceStatus" role="status">${t.loading}</div>`
    const classic = card.id === 'classic'
    const discounts = new Map()
    const promo = card.items.some(p => p.rate < 100)
    const headers = [t.plan, classic ? t.points : t.duration,
      ...(promo ? [t.base, classic ? t.first : t.deal] : [t.price])]
    const rows = card.items.map((item,i) => {
      const {originalUsdt, usdt, rate} = item
      const name = t.names[classic ? [0,2,3][i] : item.plan - 1]
      let badge = ''
      if (classic && rate < 100) {
        if (!discounts.has(rate)) discounts.set(rate, [])
        discounts.get(rate).push(name)
      } else if (!classic && item.limited) {
        badge = `<small class="offerBadge">${rate < 100 ? offer(t.saleOff, rate) : t.limited}</small>`
      }
      const base = classic ? fmt(originalUsdt) : rate < 100 ? `<s>${fmt(Math.trunc(originalUsdt))}</s>` : '—'
      return `<tr><th scope="row">${name}${badge}</th><td>${classic ? fmt(item.points) : duration(item.seconds)}</td>
        ${promo ? '<td class="regular">'+base+'</td>' : ''}
        <td class="amount">${fmt(usdt, classic && rate < 100 ? 2 : 0)}</td></tr>`
    })
    const tips = Array.from(discounts, ([rate, names]) => {
      const desc = cn() ? (locale==='zh-CN' ? '适用于' : '適用於') + names.map(n => n + t.plan).join('、') : names.join(' · ')
      return `<p class="discount"><strong>${offer(t.off,rate)}</strong>${desc}</p>`
    })
    return `<div class="priceTable"><table aria-labelledby="price-title"><thead><tr>${headers.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table></div>${tips.join('')}`
  }
  function renderTable(card) {
    if (card !== current) return
    const region = box.querySelector('.planResult')
    const restore = region.contains(document.activeElement)
    region.innerHTML = table(card)
    const retry = region.querySelector('.retryPrice')
    if (retry) retry.onclick = () => load(card)
    if (restore) (retry || box.querySelector('.closePrice')).focus({preventScroll:true})
  }
  function open(card) {
    current = card
    const {el, id, name} = card
    const title = (labels[id] || '') + (cn() ? '' : ' ') + t.title
    dialog.className = 'landingPanel editionLabel ' + id
    box.innerHTML = `<div class="priceTop">
      <div class="kind"><span class="badge">${el.querySelector('.chargeMode svg').outerHTML}</span>
      <div><h2 id="price-title"><b>${name}</b>${title}</h2><p>${labels[id==='classic'?'credits':'time']} · USDT</p></div></div>
      <button type="button" class="closePrice" autofocus><svg aria-hidden="true" viewBox="0 0 20 20" stroke="currentColor" fill="none" stroke-linecap="round" stroke-width="1.75"><path d="m5 5 10 10M5 15 15 5"/></svg></button></div>
      <div class="planResult" aria-live="polite"></div>
      <div class="priceFoot"><span dir="ltr"></span></div>`
    const close = box.querySelector('.closePrice')
    close.setAttribute('aria-label',labels.close)
    close.onclick = () => dialog.close()
    const download = el.querySelector('.downloadEdit')
    const cta = document.createElement('a')
    cta.href = download.href
    cta.download = download.download
    cta.referrerPolicy = 'no-referrer'
    cta.append(download.querySelector('svg').cloneNode(true), download.textContent.trim())
    box.querySelector('.priceFoot span').textContent = el.querySelector('.editionVersion').textContent.replace('·','  ·  ')
    box.querySelector('.priceFoot').append(cta)
    renderTable(card)
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    load(card)
  }
  function valid(data, id) {
    const classic = id === 'classic'
    return data?.edition === id && data.currency === 'USDT' && Array.isArray(data.items) &&
      data.items.length === (classic ? 3 : 4) &&
      data.items.every((p,i) => Number.isFinite(p.usdt) && p.usdt > 0 &&
        Number.isInteger(p.rate) && p.rate > 0 && p.rate <= 100 &&
        (classic ? Number.isSafeInteger(p.points) && p.points > 0 && Number.isFinite(p.originalUsdt) && p.originalUsdt > 0 :
          p.plan === i+1 && Number.isSafeInteger(p.seconds) && p.seconds > 0 && p.seconds % 60 === 0 &&
          (p.rate === 100 || Number.isFinite(p.originalUsdt) && p.originalUsdt > p.usdt)))
  }
  function load(card) {
    if (card.request) return card.request
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 12000)
    if (card.error || Date.now() - card.loaded > 30000) {
      card.error = false
      card.items = null
      renderTable(card)
    }
    card.request = fetch('https://99999.lol/studio-downloads/plans.json?edition=' + card.id,{
      credentials:'omit', cache:'no-store', redirect:'error', referrerPolicy:'no-referrer', signal:controller.signal
    }).then(async response => {
      if (!response.ok) throw Error('catalog')
      const data = await response.json()
      if (!valid(data,card.id)) throw Error('catalog')
      card.items = data.items
      card.loaded = Date.now()
    }).catch(() => {
      card.items = null
      card.error = true
    }).finally(() => {
      clearTimeout(timer)
      card.request = null
      updateButton(card)
      renderTable(card)
    })
    return card.request
  }
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close() })
  dialog.onclose = () => {
    if (!dialog.open) {
      current = null
      box.replaceChildren()
    }
  }
  window.editionPlans = {
    translate(lang) {
      locale = lang
      t = window.planLocales[lang] || window.planLocales.en
      labels = window.editionLocales[lang] || window.editionLocales.en
      const rtl = ['ar','he','fa','ur'].includes(locale)
      for (const c of cards) {
        c.button.querySelector('.start').dir = rtl ? 'rtl' : 'ltr'
        updateButton(c)
      }
      if (current && dialog.open) open(current)
    }
  }
  for (const card of cards) {
    card.button.onclick = () => open(card)
    load(card)
  }
  const resize = () => cards.forEach(fit)
  document.fonts.ready.then(resize)
  window.addEventListener('resize', resize)
  document.addEventListener('visibilitychange', () => { if (!document.hidden) cards.forEach(load) })
  window.addEventListener('pageshow', e => { if (e.persisted) cards.forEach(load) })
  setInterval(() => { if (current && dialog.open && !document.hidden) load(current) },30000)
})()

