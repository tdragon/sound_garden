import { bindInputs, Choices, type Pair, type Position } from './controls'

function element<T extends HTMLElement = HTMLElement>(selector: string) {
  const node = document.querySelector<T>(selector)
  if (!node) throw new Error(`Missing garden element ${selector}`)
  return node
}

function paintGarden() {
  // Seed the scenery independently of the shuffled voices.
  let seed = 41
  function random() {
    seed = seed * 16807 % 2147483647
    return seed / 2147483647
  }
  function scatter(count: number, draw: (i: number) => string) {
    return Array.from({ length: count }, (_, i) => draw(i)).join('')
  }
  function plant(name: string, x: number, y: number, scale: number, color: string) {
    return `<use href="#${name}" color="${color}" transform="translate(${x} ${y}) rotate(${random()*70-35}) scale(${scale})"/>`
  }
  function bush(x: number, y: number, r: number, fill: string) {
    return `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}"/>` +
      scatter(15, () => {
        const a = random() * Math.PI * 2
        const d = random() * r * .87
        return `<ellipse rx="${r*.043}" ry="${r*.1}" fill="${random()>.5?'#f7ff86':'#125538'}" opacity=".23"
          transform="translate(${x+d*Math.cos(a)} ${y+d*Math.sin(a)}) rotate(${random()*120-60})"/>`
      })
  }
  element('#trees').innerHTML = scatter(31, i => {
    const x = i * 48
    const h = 20 + random() * 55 + Math.abs(x-720) * .12
    return `<ellipse fill="${i%2 ? '#80bf7d':'#74b789'}" cx="${x}" cy="426" rx="${h*.36}" ry="${h}"/>
      <path d="M${x} 443v-${h*.8}" stroke="#689b67" stroke-width="5"/>`
  }) + [0, 1440].map(x => `<g transform="translate(${x} 0) scale(${x ? -1:1} 1)">
    <path d="M-20 620Q78 360 36 94L104 80Q98 280 150 248L246 163Q197 274 116 307L135 588" fill="#946033"/>
    <path d="M16 591Q83 397 65 200M91 305L93 434" stroke="#794621" fill="none" stroke-width="14" stroke-linecap="round"/>
    ${bush(12,164,151,'#338054')}${bush(121,153,100,'#4b9651')}${bush(194,130,73,'#6fb942')}
    ${bush(35,32,175,'#63ae46')}${bush(160,28,115,'#91c945')}${bush(280,31,79,'#a8d956')}
    ${bush(13,399,129,'#327c50')}${bush(130,438,100,'#569d47')}
  </g>`).join('')
  element('#hedge').innerHTML = '<rect y="507" width="1440" height="180" fill="#317c50"/>' +
    scatter(19, i => bush(i*81, 515+random()*34, 91+random()*37, 'url(#bush)')) +
    scatter(26, i => bush(i*59, 633+random()*27, 62+random()*39, i%2 ? '#327e51':'#378752')) +
    scatter(70, i => plant('sprig', i*21, 477+random()*159, .31+random()*.45, i%2?'#63a73f':'#8fc644')) +
    scatter(58, i => plant('flower', random()*1440, 455+random()*173, .32+random()*.46, i%3?'#fffad1':'#ff9679'))
  element('#meadow').innerHTML = scatter(110, i => {
    const x = random()*1440
    const y = 665+random()*235
    if (Math.abs(x-720) < 225) return ''
    return i%4 ? `<path fill="none" stroke="#70a83d" opacity=".62" stroke-width="4"
      stroke-linecap="round" d="M${x} ${y}l-4 -9m10 10 5-6"/>` :
      plant('flower',x,y,.4+random()*.48,'#fffde0')
  })
  element('#border').innerHTML = scatter(20, i => {
    const x = i*76
    const y = 975-235*Math.pow(Math.abs(x-720)/720, 4)
    return bush(x,y,111,i%2?'#257751':'#3e934d') +
      plant('sprig',x,y-52,1.35,'#70b744') +
      plant('flower',x+23,y-87,1.13,i%3?'#ff8b67':'#ffcc39')
  })
}

type Phase = 'entry' | 'preview' | 'question' | 'confirmed'
export type GardenAction =
  | { type: 'listen' | 'wake' | 'again' | 'assist' | 'next' }
  | { type: 'tap', time: number }
  | { type: 'volume', value: number }
  | { type: 'pause' | 'mute' | 'slow' | 'vibration', value: boolean }
  | { type: 'audition', position: Position, voice: string }
  | { type: 'choose', position: Position, voice: string }

export function mountGarden(emit: (action: GardenAction) => void) {
  paintGarden()
  const button = (id: string) => element<HTMLButtonElement>('#' + id)
  const slider = element<HTMLInputElement>('[type=range]')
  const vibration = element<HTMLInputElement>('#vibrate')
  const help = element<HTMLDialogElement>('dialog')
  const nests = [element<HTMLButtonElement>('.left'), element<HTMLButtonElement>('.right')] as const
  const stump = button('stump')
  const choose = button('choose')
  const light = element('.pulse i')
  const voices = new Choices<string>(['a', 'b'])
  let phase: Phase = 'entry'
  let paused = false
  let resumeTarget: Element | null = null
  let muted = false
  let slow = false
  let timer: number | undefined
  let lastBeat = 0
  let countIn = 0

  function beat(countingIn: boolean) {
    if (paused || help.open) return
    light.getAnimations().forEach(animation => animation.cancel())
    light.animate([
      { background: '#ffcb44', boxShadow: '0 0 0 7px #ffcd4955' },
      { background: '#afbcaa', boxShadow: '0 0 0 0 #ffcd4900' },
    ], 340)
    if (countingIn && vibration.checked) navigator.vibrate?.(35)
  }

  function beatInterval() {
    return slow ? 1500 : 750
  }

  function tick() {
    lastBeat = performance.now()
    beat(countIn > 0)
    if (countIn > 0) countIn--
    timer = window.setTimeout(tick, beatInterval())
  }

  function clock() {
    window.clearTimeout(timer)
    light.getAnimations().forEach(animation => animation.cancel())
    if (phase !== 'question' || paused || help.open) return
    tick()
  }

  function toggleLabel(id: string, name: string, icon: string) {
    const control = button(id)
    control.querySelector('span')!.textContent = name
    control.querySelector('use')!.setAttribute('href', '#' + icon)
  }

  function render() {
    const question = phase === 'question'
    const captions = {
      entry: "Want to hear who's here?",
      preview: 'Comfortable? Try it again or wake the birds.',
      question: 'Which bird sang it back?',
      confirmed: 'Ready for another pair?',
    }
    element('#caption').textContent = paused ? 'Garden paused' : muted ?
      'Sound is muted. Unmute to listen.' : captions[phase]
    toggleLabel('mute', muted ? 'Unmute' : 'Mute', muted ? 'muted' : 'sound')
    toggleLabel('pause-toggle', paused ? 'Resume' : 'Pause', paused ? 'play' : 'pause')
    button('listen').hidden = phase !== 'entry' || paused || muted
    button('wake').hidden = phase !== 'preview' || paused || muted
    button('again').hidden = phase === 'entry' || paused || muted
    button('slow').hidden = !question || paused
    button('assist').hidden = !question || paused || muted
    button('next').hidden = phase !== 'confirmed' || paused || muted
    choose.hidden = !question || paused || muted
    for (const nest of nests) nest.disabled = paused || (!question && !muted)
    stump.disabled = paused || (phase === 'entry' && !muted)
    button('guide').disabled = paused
    button('again').setAttribute('aria-label', phase === 'question' ? 'Again (Replay)' : 'Again')
    clock()
  }

  function showPair(pair: Pair<string>) {
    voices.setPair(pair)
    startQuestion()
  }

  function startQuestion() {
    choose.disabled = true
    phase = 'question'
    render()
    button('again').focus({ preventScroll: true })
  }

  function preview() {
    phase = 'preview'
    voices.clear()
    choose.disabled = true
    countIn = 0
    render()
    button('again').focus()
    emit({ type: 'listen' })
  }

  button('listen').onclick = preview
  button('wake').onclick = () => {
    showPair(Math.random() < .5 ? ['a', 'b'] : ['b', 'a'])
    emit({ type: 'wake' })
  }
  button('next').onclick = () => {
    voices.reverse()
    startQuestion()
    emit({ type: 'next' })
  }
  button('again').onclick = () => {
    if (phase === 'preview') preview()
    else emit({ type: 'again' })
  }
  button('assist').onclick = () => {
    countIn = 4
    clock()
    emit({ type: 'assist' })
  }
  button('slow').onclick = () => {
    slow = !slow
    button('slow').setAttribute('aria-pressed', String(slow))
    const remaining = lastBeat + beatInterval() - performance.now()
    // If the faster beat would already be past, finish the current interval.
    if (remaining > 0) {
      window.clearTimeout(timer)
      timer = window.setTimeout(tick, remaining)
    }
    emit({ type: 'slow', value: slow })
  }
  function audition(position: Position) {
    if (muted) {
      nests[position].focus()
      return
    }
    const voice = voices.audition(position)
    choose.disabled = false
    emit({ type: 'audition', position, voice })
  }
  nests[0].onclick = () => audition(0)
  nests[1].onclick = () => audition(1)
  choose.onclick = () => {
    const answer = voices.confirm()
    if (!answer || muted || paused) return
    phase = 'confirmed'
    choose.disabled = true
    countIn = 0
    render()
    button('next').focus()
    emit({ type: 'choose', ...answer })
  }
  bindInputs(stump, time => emit({ type: 'tap', time }))
  button('mute').onclick = () => {
    muted = !muted
    countIn = 0
    voices.clear()
    choose.disabled = true
    if (!muted) phase = 'entry'
    render()
    emit({ type: 'mute', value: muted })
  }
  button('pause-toggle').onclick = () => {
    paused = !paused
    if (paused) resumeTarget = document.activeElement
    countIn = paused || phase !== 'question' || muted ? 0 : 4
    render()
    if (!paused) {
      if (resumeTarget instanceof HTMLElement) resumeTarget.focus({ preventScroll: true })
      resumeTarget = null
    }
    emit({ type: 'pause', value: paused })
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && !paused && phase !== 'entry') button('pause-toggle').click()
  })
  slider.oninput = () => {
    const value = slider.valueAsNumber
    element('output').textContent = value + '%'
    slider.setAttribute('aria-valuetext', value + '%')
    slider.style.setProperty('--level', value + '%')
    emit({ type: 'volume', value: value / 100 })
  }
  button('quieter').onclick = () => {
    slider.stepDown(5)
    slider.dispatchEvent(new Event('input'))
  }
  button('louder').onclick = () => {
    slider.stepUp(5)
    slider.dispatchEvent(new Event('input'))
  }
  vibration.onchange = () => emit({ type: 'vibration', value: vibration.checked })
  for (const id of ['guide', 'keys']) {
    button(id).onclick = () => {
      element('#help-title').textContent = id === 'guide' ? 'Garden guide' : 'Keyboard shortcuts'
      help.showModal()
      clock()
    }
  }
  help.onclose = clock
  render()
  return { showPair, beat }
}
