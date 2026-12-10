(() => {
  const doc = document.documentElement;
  doc.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Header ao rolar + CTA flutuante */
  const header = document.querySelector('.header');
  const floatCta = document.querySelector('.float-cta');
  const hero = document.querySelector('.hero');
  const progress = document.getElementById('progress');
  const heroMedia = document.querySelector('.hero__media');
  let ticking = false;
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 24);
    floatCta.classList.toggle('is-visible', y > hero.offsetHeight * 0.8);
    const max = document.documentElement.scrollHeight - innerHeight;
    progress.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    // parallax decorativo do hero: só enquanto ele está visível
    if (!reduce && y < hero.offsetHeight) heroMedia.style.transform = `translate3d(0, ${y * 0.3}px, 0)`;
    ticking = false;
  };
  window.addEventListener('scroll', () => {
    if (!ticking) { ticking = true; requestAnimationFrame(onScroll); }
  }, { passive: true });
  onScroll();

  /* Menu mobile */
  const burger = document.getElementById('burger');
  const nav = document.getElementById('nav');
  const setMenu = (open) => {
    nav.classList.toggle('is-open', open);
    burger.setAttribute('aria-expanded', String(open));
    burger.setAttribute('aria-label', open ? 'Fechar menu' : 'Abrir menu');
    document.body.style.overflow = open ? 'hidden' : '';
  };
  burger.addEventListener('click', () => setMenu(!nav.classList.contains('is-open')));
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) setMenu(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') setMenu(false); });

  /* Reveal com stagger por grupo (delays não uniformes) */
  const stagger = [0, 60, 110, 150, 185, 215, 240];
  const groups = new Map();
  document.querySelectorAll('.reveal').forEach((el) => {
    const parent = el.parentElement;
    const i = groups.get(parent) || 0;
    groups.set(parent, i + 1);
    el.style.setProperty('--d', `${stagger[Math.min(i, stagger.length - 1)]}ms`);
  });
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      entry.target.classList.add('is-in');
      io.unobserve(entry.target);
    });
  }, { rootMargin: '0px 0px -10% 0px', threshold: 0.12 });
  document.querySelectorAll('.reveal, .reveal-clip').forEach((el) => io.observe(el));

  /* Contadores */
  const counters = document.querySelectorAll('[data-count]');
  const fmt = new Intl.NumberFormat('pt-BR');
  const runCounter = (el) => {
    const target = Number(el.dataset.count);
    if (reduce) { el.textContent = fmt.format(target); return; }
    const dur = 1400;
    const start = performance.now();
    const tick = (now) => {
      const t = Math.min((now - start) / dur, 1);
      const eased = 1 - Math.pow(1 - t, 4);
      el.textContent = fmt.format(Math.round(target * eased));
      if (t < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  const cio = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      runCounter(entry.target);
      cio.unobserve(entry.target);
    });
  }, { threshold: 0.6 });
  counters.forEach((el) => cio.observe(el));

  /* Link ativo na navegação */
  const links = [...nav.querySelectorAll('a:not(.btn)')];
  const sections = [...document.querySelectorAll('main section')];
  const sio = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      links.forEach((a) => a.classList.toggle('is-active', a.getAttribute('href') === `#${entry.target.id}`));
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sections.forEach((s) => sio.observe(s));

  /* Toggle mensal / anual */
  const toggle = document.querySelector('.toggle');
  const prices = document.querySelectorAll('.price__value span');
  toggle.addEventListener('click', (e) => {
    const btn = e.target.closest('.toggle__btn');
    if (!btn || btn.classList.contains('is-active')) return;
    const period = btn.dataset.period;
    toggle.dataset.active = period;
    toggle.querySelectorAll('.toggle__btn').forEach((b) => {
      const on = b === btn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    prices.forEach((p) => {
      p.classList.add('is-swapping');
      setTimeout(() => {
        p.textContent = p.dataset[period];
        p.classList.remove('is-swapping');
      }, reduce ? 0 : 180);
    });
  });

  /* Botões de plano preenchem o formulário */
  const planoSelect = document.getElementById('plano');
  document.querySelectorAll('[data-plan]').forEach((a) => {
    a.addEventListener('click', () => { planoSelect.value = a.dataset.plan; });
  });

  /* Formulário → WhatsApp */
  const WHATSAPP = '5500000000000'; // TODO: substituir pelo número real da academia (DDI + DDD + número)
  const form = document.getElementById('form');
  const status = document.getElementById('formStatus');
  const tel = document.getElementById('tel');
  tel.addEventListener('input', () => {
    const d = tel.value.replace(/\D/g, '').slice(0, 11);
    let out = d;
    if (d.length > 2) out = `(${d.slice(0, 2)}) ${d.slice(2)}`;
    if (d.length > 7) out = `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
    tel.value = out;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const nome = form.nome.value.trim();
    const digits = tel.value.replace(/\D/g, '');
    form.nome.setAttribute('aria-invalid', String(nome.length < 2));
    tel.setAttribute('aria-invalid', String(digits.length < 10));
    if (nome.length < 2 || digits.length < 10) {
      status.textContent = 'Preencha seu nome e um WhatsApp válido.';
      status.classList.add('is-error');
      return;
    }
    status.classList.remove('is-error');
    const msg = `Olá, Prime Performance! Quero agendar minha aula experimental.\n\nNome: ${nome}\nWhatsApp: ${tel.value}\nObjetivo: ${form.objetivo.value}\nPlano de interesse: ${form.plano.value}`;
    const link = document.createElement('a');
    link.href = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(msg)}`;
    link.target = '_blank';
    link.rel = 'noopener';
    link.className = 'btn btn--ghost';
    link.textContent = 'Enviar pelo WhatsApp';
    status.textContent = 'Perfeito! Confirme seu agendamento pelo WhatsApp: ';
    status.append(link);
    form.reset();
  });


  /* Título do hero: entra palavra por palavra (uma única vez) */
  const title = document.querySelector('[data-split]');
  if (title) {
    let i = 0;
    const wrapWords = (node) => {
      [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) { frag.append(part); return; }
            const w = document.createElement('span'); w.className = 'w';
            const inner = document.createElement('span'); inner.textContent = part;
            inner.style.setProperty('--wd', `${120 + i * 70}ms`); i++;
            w.append(inner); frag.append(w);
          });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') wrapWords(n);
      });
    };
    wrapWords(title);
  }

  /* Grade de aulas */
  const DAYS = [
    { k: 'Seg', n: 'Segunda' }, { k: 'Ter', n: 'Terça' }, { k: 'Qua', n: 'Quarta' },
    { k: 'Qui', n: 'Quinta' }, { k: 'Sex', n: 'Sexta' }, { k: 'Sáb', n: 'Sábado' },
  ];
  const A = (t, name, desc, lvl, dur) => ({ t, name, desc, lvl, dur });
  const GRID = {
    Seg: [A('06:30','HIIT Prime','Intervalado de alta intensidade',3,45), A('07:30','Mobilidade','Amplitude e prevenção de lesões',1,40), A('12:15','Funcional express','Treino completo no horário de almoço',2,30), A('18:30','Cross training','Levantamentos + metcon',3,60), A('19:45','Core & abdômen','Estabilidade e força do tronco',2,30)],
    Ter: [A('06:30','Funcional','Força, potência e coordenação',2,50), A('09:00','Treino 50+','Força e equilíbrio com segurança',1,45), A('18:00','Glúteos & pernas','Foco em membros inferiores',3,45), A('19:15','HIIT Prime','Intervalado de alta intensidade',3,45)],
    Qua: [A('06:30','Cross training','Levantamentos + metcon',3,60), A('12:15','HIIT express','30 minutos que valem por 60',3,30), A('18:30','Funcional','Força, potência e coordenação',2,50), A('19:45','Mobilidade','Amplitude e prevenção de lesões',1,40)],
    Qui: [A('06:30','HIIT Prime','Intervalado de alta intensidade',3,45), A('09:00','Treino 50+','Força e equilíbrio com segurança',1,45), A('18:00','Upper body','Peito, costas, ombros e braços',2,45), A('19:15','Cross training','Levantamentos + metcon',3,60)],
    Sex: [A('06:30','Funcional','Força, potência e coordenação',2,50), A('12:15','Core & abdômen','Estabilidade e força do tronco',2,30), A('18:00','HIIT Prime','Intervalado de alta intensidade',3,45), A('19:00','Mobilidade','Desacelere e recupere a semana',1,40)],
    'Sáb': [A('09:00','Prime Challenge','Treino em equipes, todo sábado',3,60), A('10:30','Funcional','Força, potência e coordenação',2,50), A('11:30','Alongamento','Recuperação ativa',1,40)],
  };
  const tabs = document.querySelector('.tabs');
  const pill = tabs.querySelector('.tabs__pill');
  const schedule = document.getElementById('schedule');
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const slotDelays = [0, 50, 90, 125, 155, 180];
  const renderDay = (k) => {
    schedule.innerHTML = GRID[k].map((c, i) => `
      <article class="slot" style="--sd:${slotDelays[Math.min(i, slotDelays.length - 1)]}ms">
        <time>${esc(c.t)}</time>
        <div><h3>${esc(c.name)}</h3><p>${esc(c.desc)}</p></div>
        <div class="slot__meta"><span>${c.dur} min</span>
          <span class="lvl-bars" aria-label="Intensidade ${c.lvl} de 3">${[1,2,3].map((n) => `<i class="${n <= c.lvl ? 'on' : ''}"></i>`).join('')}</span>
        </div>
      </article>`).join('');
  };
  DAYS.forEach((d, i) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'tabs__btn'; b.role = 'tab'; b.id = `tab-${i}`;
    b.dataset.day = d.k; b.dataset.i = i;
    b.setAttribute('aria-selected', 'false'); b.setAttribute('aria-controls', 'schedule');
    b.innerHTML = `${d.k}<small>${d.n}</small>`;
    tabs.append(b);
  });
  const tabBtns = [...tabs.querySelectorAll('.tabs__btn')];
  let current = null, swapTimer;
  const selectDay = (i, animate = true) => {
    if (i === current) return;
    current = i;
    tabBtns.forEach((b, j) => { b.setAttribute('aria-selected', String(j === i)); b.tabIndex = j === i ? 0 : -1; });
    schedule.setAttribute('aria-labelledby', tabBtns[i].id);
    pill.style.transform = `translateX(${i * 100}%)`;
    clearTimeout(swapTimer);
    if (!animate || reduce) { renderDay(DAYS[i].k); return; }
    schedule.classList.add('is-out');
    swapTimer = setTimeout(() => { renderDay(DAYS[i].k); schedule.classList.remove('is-out'); }, 150);
  };
  tabs.addEventListener('click', (e) => { const b = e.target.closest('.tabs__btn'); if (b) selectDay(Number(b.dataset.i)); });
  tabs.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key) || current === null) return;
    const n = (current + (e.key === 'ArrowRight' ? 1 : -1) + DAYS.length) % DAYS.length;
    selectDay(n); tabBtns[n].focus();
  });
  const today = new Date().getDay(); // 0 = domingo
  selectDay(today === 0 ? 0 : today - 1, false);

  /* Spotlight nos cards de serviço (só com mouse) */
  if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
    document.querySelectorAll('.service').forEach((card) => {
      card.addEventListener('pointermove', (e) => {
        const r = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${e.clientX - r.left}px`);
        card.style.setProperty('--my', `${e.clientY - r.top}px`);
      });
    });
  }

  /* Calculadora de IMC */
  const peso = document.getElementById('peso');
  const altura = document.getElementById('altura');
  const bmiValue = document.getElementById('bmiValue');
  const bmiClass = document.getElementById('bmiClass');
  const bmiPos = document.getElementById('bmiPos');
  const bmiWater = document.getElementById('bmiWater');
  const bmiProt = document.getElementById('bmiProt');
  const nf1 = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  // escala do medidor: 15 → 40 de IMC, segmentos 15–18,5 / 18,5–25 / 25–30 / 30–40 (proporções da trilha)
  const toPct = (v) => {
    const segs = [[15, 18.5, 0, 22], [18.5, 25, 22, 48], [25, 30, 48, 68], [30, 40, 68, 100]];
    const c = Math.min(Math.max(v, 15), 40);
    const [a, b, pa, pb] = segs.find(([a, b]) => c <= b) || segs[3];
    return pa + ((c - a) / (b - a)) * (pb - pa);
  };
  let shown = 0, rafId;
  const animateNumber = (to) => {
    cancelAnimationFrame(rafId);
    if (reduce) { shown = to; bmiValue.textContent = nf1.format(to); return; }
    const from = shown, start = performance.now();
    const step = (now) => {
      const t = Math.min((now - start) / 450, 1);
      shown = from + (to - from) * (1 - Math.pow(1 - t, 3));
      bmiValue.textContent = nf1.format(shown);
      if (t < 1) rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
  };
  const calcBmi = () => {
    const kg = parseFloat(peso.value.replace(',', '.'));
    const cm = parseFloat(altura.value.replace(',', '.'));
    if (!(kg >= 30 && kg <= 300 && cm >= 120 && cm <= 230)) {
      bmiClass.textContent = 'Informe peso entre 30–300 kg e altura entre 120–230 cm';
      bmiClass.className = 'bmi__class is-warn';
      return;
    }
    const v = kg / ((cm / 100) ** 2);
    animateNumber(v);
    let label = 'Peso adequado', cls = '';
    if (v < 18.5) { label = 'Abaixo do peso'; cls = 'is-warn'; }
    else if (v >= 30) { label = 'Obesidade'; cls = 'is-alert'; }
    else if (v >= 25) { label = 'Sobrepeso'; cls = 'is-warn'; }
    bmiClass.textContent = label;
    bmiClass.className = `bmi__class ${cls}`;
    // a camada mede a largura da trilha, então translateX(%) = posição na escala
    bmiPos.style.transform = `translateX(${toPct(v)}%)`;
    bmiWater.textContent = `${nf1.format(kg * 0.035)} L`;
    bmiProt.textContent = `${Math.round(kg * 1.6)}–${Math.round(kg * 2.2)} g`;
  };
  [peso, altura].forEach((el) => el.addEventListener('input', calcBmi));
  document.getElementById('bmiForm').addEventListener('submit', (e) => e.preventDefault());
  const bio = new IntersectionObserver((entries) => {
    if (entries[0].isIntersecting) { calcBmi(); bio.disconnect(); }
  }, { threshold: 0.4 });
  bio.observe(document.querySelector('.bmi__card'));

  document.getElementById('ano').textContent = new Date().getFullYear();
})();
