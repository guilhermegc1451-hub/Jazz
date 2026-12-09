(() => {
  const doc = document.documentElement;
  doc.classList.add('js');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Header ao rolar + CTA flutuante */
  const header = document.querySelector('.header');
  const floatCta = document.querySelector('.float-cta');
  const hero = document.querySelector('.hero');
  const onScroll = () => {
    const y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 24);
    floatCta.classList.toggle('is-visible', y > hero.offsetHeight * 0.8);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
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
  const sections = links.map((a) => document.querySelector(a.getAttribute('href'))).filter(Boolean);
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

  document.getElementById('ano').textContent = new Date().getFullYear();
})();
