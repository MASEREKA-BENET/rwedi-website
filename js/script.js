(async () => {
  let finishContent;
  if (location.protocol !== "file:") {
    try { finishContent = await (await import("./content.js")).loadContent(); }
    catch (error) { console.warn("Using the static RAANET page.", error.message); }
  }
  const nav = document.querySelector('.site-nav');
  const menuButton = document.querySelector('.menu-toggle');
  const current = window.location.pathname.split('/').pop() || 'index.html';
  const inHtmlDirectory = window.location.pathname.split('/').slice(-2, -1)[0] === 'html' || location.pathname.includes('/p/');
  const siteHref = href => inHtmlDirectory
    ? (href.startsWith('index.html') ? `../${href}` : href)
    : (href.startsWith('index.html') ? href : `html/${href}`);
  const assetSrc = src => new URL(src, new URL(inHtmlDirectory ? '../' : './', location.href)).href;
  const groups = [
    { title: 'Home', href: 'index.html' },
    { title: 'About Us', href: 'about.html', items: [
      ['Organisation Overview', 'about.html#overview'],
      ['Mission and Vision', 'about.html#mission-vision'],
      ['Our Founders', 'about.html#founders'],
      ['Governance', 'about.html#governance'],
      ['Our Team', 'about.html#founders'],
      ['Youth Advisory', 'contact.html#contact-form'],
      ['Board Members', 'about.html#governance'],
      ['Our Networks', 'index.html#partners']
    ] },
    { title: 'Our Projects', href: 'projects.html', items: [['Current Project', 'projects.html#current-project'], ['Project Details', 'projects.html#project-impact']] },
    { title: 'Our Programs', href: 'programmes.html', items: [['Agriculture and Food Security', 'programmes.html#agriculture'], ['Youth Empowerment', 'programmes.html#youth'], ['Education and Human Development', 'programmes.html#education'], ['Environment and Resilience', 'programmes.html#environment']] },
    { title: 'News & Updates', href: 'news.html', items: [['News', 'news.html#news'], ['Events', 'news.html#events'], ['Success Stories', 'news.html#success-stories']] },
    { title: 'Our Partners', href: 'index.html#partners', items: [['Partnership approach', 'index.html#partners'], ['Become a Partner', 'contact.html#partner']] },
    { title: 'Contact Us', href: 'contact.html' },
    { title: 'Support RAANET', href: 'contact.html#get-involved', cta: true }
  ];

  if (nav) {
    nav.innerHTML = groups.map((group, index) => {
      const active = current === group.href.split('#')[0] && !group.href.includes('#') && !group.cta;
      const itemLinks = group.items ? `<div class="nav-dropdown" id="nav-dropdown-${index}">${group.items.map(([label, href]) => `<a href="${siteHref(href)}">${label}</a>`).join('')}</div>` : '';
      return `<div class="nav-item${group.items ? ' has-dropdown' : ''}${group.cta ? ' nav-support' : ''}"><a class="nav-link${group.cta ? ' nav-cta' : ''}" href="${siteHref(group.href)}"${active ? ' aria-current="page"' : ''}${group.items ? ` aria-haspopup="true" aria-expanded="false" aria-controls="nav-dropdown-${index}"` : ''}>${group.title}${group.items ? '<span class="dropdown-chevron" aria-hidden="true"></span>' : ''}</a>${itemLinks}</div>`;
    }).join('');
  }

  const closeDropdowns = (except) => nav?.querySelectorAll('.has-dropdown > .nav-link').forEach(link => {
    if (link !== except) { link.setAttribute('aria-expanded', 'false'); link.parentElement.classList.remove('dropdown-open'); }
  });
  nav?.querySelectorAll('.has-dropdown > .nav-link').forEach(link => {
    link.addEventListener('click', event => {
      if (window.matchMedia('(max-width: 1480px)').matches) {
        event.preventDefault();
        const open = link.getAttribute('aria-expanded') === 'true';
        closeDropdowns(link);
        link.setAttribute('aria-expanded', String(!open));
        link.parentElement.classList.toggle('dropdown-open', !open);
      }
    });
    link.addEventListener('keydown', event => {
      if (event.key === 'ArrowDown') { event.preventDefault(); link.setAttribute('aria-expanded', 'true'); link.parentElement.classList.add('dropdown-open'); link.parentElement.querySelector('.nav-dropdown a')?.focus(); }
    });
  });

  if (menuButton && nav) {
    const closeMenu = () => { menuButton.setAttribute('aria-expanded', 'false'); nav.classList.remove('is-open'); closeDropdowns(); };
    menuButton.addEventListener('click', () => {
      const open = menuButton.getAttribute('aria-expanded') === 'true';
      menuButton.setAttribute('aria-expanded', String(!open)); nav.classList.toggle('is-open', !open);
    });
    nav.addEventListener('click', event => { if (event.target.closest('.nav-dropdown a') || !event.target.closest('.has-dropdown')) closeMenu(); });
    document.addEventListener('keydown', event => { if (event.key === 'Escape') { closeMenu(); menuButton.focus(); } });
    document.addEventListener('click', event => { if (!nav.contains(event.target) && !menuButton.contains(event.target)) closeMenu(); });
  }

  const hero = document.querySelector('.hero');
  const slides = hero ? Array.from(hero.querySelectorAll('.hero-slide')) : [];
  if (slides.length) {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let active = Math.max(0, slides.findIndex(slide => slide.classList.contains('is-active')));
    let paused = reducedMotion.matches;
    let timer;
    const heading = hero.querySelector('h1'), description = hero.querySelector('.hero-copy > p:not(.eyebrow)'), button = hero.querySelector('.hero-actions a');
    const initialHeading = heading?.cloneNode(true), initialDescription=description?.textContent, initialButton=button?.cloneNode(true);
    const setSlide = index => {
      active = (index + slides.length) % slides.length;
      const slide = slides[active];
      if (heading && initialHeading) heading.replaceChildren(...(slide.dataset.headline ? [document.createTextNode(slide.dataset.headline)] : [...initialHeading.cloneNode(true).childNodes]));
      if (description) description.textContent=slide.dataset.body || initialDescription;
      if (button && initialButton) { button.textContent=slide.dataset.label || initialButton.textContent; button.href=slide.dataset.url || initialButton.href; }
      slides.forEach((slide, slideIndex) => slide.classList.toggle('is-active', slideIndex === active));
    };
    setSlide(active);
    const stop = () => { window.clearInterval(timer); timer = undefined; };
    const start = () => {
      stop();
      if (slides.length > 1 && !paused && !document.hidden) timer = window.setInterval(() => setSlide(active + 1), 6500);
    };
    document.addEventListener('visibilitychange', start);
    reducedMotion.addEventListener?.('change', event => { paused = event.matches; start(); });
    start();
  }

  const pageHero = document.querySelector('.page-hero');
  const backgrounds = JSON.parse(pageHero?.dataset.backgrounds || '[]');
  if (pageHero && backgrounds?.length) {
    const backdrop = document.createElement('div');
    backdrop.className = 'page-hero-background';
    backdrop.setAttribute('aria-hidden', 'true');
    const currentPhoto = document.createElement('img');
    const nextPhoto = document.createElement('img');
    currentPhoto.className = 'page-hero-photo is-visible';
    nextPhoto.className = 'page-hero-photo';
    currentPhoto.alt = '';
    nextPhoto.alt = '';
    currentPhoto.fetchPriority = 'high';
    currentPhoto.src = assetSrc(backgrounds[0].src);
    backdrop.append(currentPhoto, nextPhoto);
    pageHero.prepend(backdrop);

    const picker = document.createElement('div');
    picker.className = 'page-background-picker';
    picker.setAttribute('role', 'group');
    picker.setAttribute('aria-label', 'Choose a page background photo');
    let visiblePhoto = currentPhoto;
    let activeIndex = 0;
    backgrounds.forEach((background, index) => {
      const choice = document.createElement('button');
      choice.className = 'page-background-choice';
      choice.type = 'button';
      choice.setAttribute('aria-label', `Use ${background.label.toLowerCase()} photo as background`);
      choice.setAttribute('aria-pressed', String(index === activeIndex));
      const thumbnail = document.createElement('img');
      thumbnail.src = assetSrc(background.src);
      thumbnail.alt = '';
      thumbnail.loading = 'lazy';
      const label = document.createElement('span');
      label.textContent = background.label;
      choice.append(thumbnail, label);
      choice.addEventListener('click', () => {
        if (index === activeIndex) return;
        activeIndex = index;
        picker.querySelectorAll('.page-background-choice').forEach((button, buttonIndex) => button.setAttribute('aria-pressed', String(buttonIndex === index)));
        const next = visiblePhoto === currentPhoto ? nextPhoto : currentPhoto;
        next.classList.remove('is-visible');
        next.onload = () => {
          requestAnimationFrame(() => {
            next.classList.add('is-visible');
            visiblePhoto.classList.remove('is-visible');
            visiblePhoto = next;
          });
        };
        next.src = assetSrc(background.src);
        if (next.complete && next.naturalWidth) next.onload();
      });
      picker.append(choice);
    });
    pageHero.querySelector('.page-hero-inner')?.append(picker);
  }

  document.querySelectorAll('[data-current-year]').forEach(node => { node.textContent = String(new Date().getFullYear()); });
  document.querySelectorAll('.footer-location').forEach(node => { node.textContent = 'Proposed headquarters: Kasese Municipality, Kasese District, Uganda'; });
  finishContent?.();
  const footerWhatsApp = document.querySelector('.footer-connect a[href^="https://wa.me/"]');
  if (footerWhatsApp && !footerWhatsApp.hidden) {
    const chatButton = footerWhatsApp.cloneNode(false);
    chatButton.className = 'floating-whatsapp';
    chatButton.title = 'Chat with RAANET on WhatsApp';
    chatButton.setAttribute('aria-label', chatButton.title);
    const chatIcon = new Image(29, 29);
    chatIcon.src = assetSrc('assets/whatsapp.svg');
    chatIcon.alt = '';
    chatButton.append(chatIcon);
    document.body.append(chatButton);
  }
  document.querySelectorAll('[data-email-form]').forEach(form => {
  const direct = document.createElement('button');
  direct.type = 'button';
  direct.className = 'button button-green';
  direct.textContent = 'Send directly to RAANET';
  const feedback = form.querySelector('[aria-live="polite"]') || document.createElement('p');
  feedback.setAttribute('aria-live', 'polite');
  form.append(direct, feedback);
  direct.onclick = async () => {
    if (!form.reportValidity()) return;
    direct.disabled = true;
    feedback.textContent = 'Sending your message…';
    const data = new FormData(form);
    try {
      const { api } = await import('./cms.js');
      await api('rpc/cms_send_inquiry', {method:'POST', body:{
        sender_name:data.get('name'), sender_email:data.get('email'),
        reason:data.get('subject') || 'General enquiry', body_text:data.get('message')
      }});
      form.reset();
      feedback.textContent = 'RAANET received your message.';
    } catch {
      feedback.textContent = 'Delivery could not be confirmed. You can also use the email draft option.';
    } finally { direct.disabled = false; }
  };
  if (form) form.addEventListener('submit', event => {
    event.preventDefault();
    const status = form.querySelector('[aria-live="polite"]');
    if (!form.reportValidity()) { if (status) status.textContent = 'Please check the required fields and try again.'; return; }
    const data = new FormData(form);
    const reason = data.get('subject') || 'General enquiry';
    const subject = `Website enquiry: ${reason}`;
    const body = `Name: ${data.get('name')}\nEmail: ${data.get('email')}\nReason: ${reason}\n\nMessage:\n${data.get('message')}`;
    const gmailComposeUrl = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(document.body.dataset.contactEmail || 'rwedi.info@gmail.com')}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    if (status) status.textContent = 'Opening Gmail with your message ready. Review it and click Send.';
    window.location.href = gmailComposeUrl;
  });
  });
})();
