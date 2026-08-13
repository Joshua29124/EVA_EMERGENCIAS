window.addEventListener('course-ready', function () {
  const course = window.COURSE;
  const $ = selector => document.querySelector(selector);
  const state = { current: 0, visited: [], practice: {}, answers: {}, submitted: false, score: 0 };
  const screen = $('#screen');
  const menu = $('#courseMenu');
  const prev = $('#prevButton');
  const next = $('#nextButton');

  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]));
  }

  function restore() {
    SCORM.init();
    const raw = SCORM.get('cmi.suspend_data');
    if (raw) {
      try { Object.assign(state, JSON.parse(raw)); } catch (_) {}
    }
    const location = Number(SCORM.get('cmi.core.lesson_location'));
    if (Number.isInteger(location)) state.current = Math.min(location, course.screens.length - 1);
    const status = SCORM.get('cmi.core.lesson_status');
    if (!status || status === 'not attempted') SCORM.set('cmi.core.lesson_status', 'incomplete');
  }

  function save() {
    SCORM.set('cmi.core.lesson_location', state.current);
    SCORM.set('cmi.suspend_data', JSON.stringify(state));
    SCORM.set('cmi.core.exit', state.submitted ? '' : 'suspend');
    SCORM.commit();
  }

  function progress() {
    const pct = Math.round((new Set(state.visited).size / course.screens.length) * 100);
    $('#progressBar').style.width = `${pct}%`;
    $('#progressLabel').textContent = `${pct}%`;
  }

  function buildMenu() {
    menu.innerHTML = course.screens.map((item, index) => `<button class="menu-item" data-index="${index}">${escapeHTML(item.section)}</button>`).join('');
    menu.addEventListener('click', event => {
      const button = event.target.closest('[data-index]');
      if (!button) return;
      const target = Number(button.dataset.index);
      if (target <= Math.max(...state.visited, 0) + 1 || state.submitted) go(target);
      else toast('Completa primero las pantallas anteriores.');
    });
  }

  const templates = {
    intro: item => `<span class="eyebrow">${item.eyebrow}</span><h1>${item.title}</h1><p class="lead">${item.lead}</p><div class="hero-band"><strong>Tu meta:</strong> ${item.note}</div>`,
    text: item => `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2>${item.paragraphs.map(p=>`<p class="lead">${p}</p>`).join('')}<div class="grid two">${item.bullets.map((b,i)=>`<div class="card"><span class="eyebrow">0${i+1}</span><h3>${b}</h3></div>`).join('')}</div>`,
    content: item => `<span class="eyebrow">${escapeHTML(item.eyebrow)}</span><h2>${escapeHTML(item.title)}</h2>${item.paragraphs.map(p=>`<p class="lead">${escapeHTML(p)}</p>`).join('')}<div class="grid two">${item.items.map((entry,i)=>`<div class="card"><span class="eyebrow">${String(i+1).padStart(2,'0')}</span><h3>${escapeHTML(entry.title)}</h3><p>${escapeHTML(entry.text)}</p></div>`).join('')}</div>`,
    shapes: item => `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2><p class="lead">La forma geométrica permite reconocer rápidamente el tipo de mensaje.</p><div class="grid four">
      <div class="card"><div class="shape circle">✓</div><h3>Círculo</h3><p>Acciones obligatorias, como usar equipo de protección.</p></div>
      <div class="card"><div class="shape ban"></div><h3>Círculo con diagonal</h3><p>Prohibiciones de acciones que pueden provocar un riesgo.</p></div>
      <div class="card"><div class="shape triangle"></div><h3>Triángulo</h3><p>Prevención y advertencia de peligro.</p></div>
      <div class="card"><div class="shape rectangle">i</div><h3>Rectángulo</h3><p>Información y orientación para emergencias.</p></div></div>`,
    colors: item => `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2><p class="lead">La norma establece usos específicos para rojo, amarillo, verde y azul.</p><div class="grid two">
      <div class="card"><div class="swatch red"></div><h3>Rojo</h3><p>Equipo contra incendio, prohibiciones, paro y desconexión.</p></div>
      <div class="card"><div class="swatch yellow"></div><h3>Amarillo</h3><p>Prevención de riesgos, delimitación y material radioactivo.</p></div>
      <div class="card"><div class="swatch green"></div><h3>Verde</h3><p>Salidas, evacuación, primeros auxilios y condiciones seguras.</p></div>
      <div class="card"><div class="swatch blue"></div><h3>Azul</h3><p>Señales para realizar acciones obligatorias.</p></div></div>`,
    pipes: item => `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2><p class="lead">El color de la tubería identifica la clase de fluido.</p><div class="pipe red"><span>Rojo · Fluidos contra incendio</span></div><div class="pipe yellow" style="color:#182235"><span>Amarillo · Fluidos peligrosos</span></div><div class="pipe green"><span>Verde · Líquidos de bajo riesgo</span></div><p class="lead">Se consideran peligrosos el aire a presión, fluidos calientes, inflamables, gas LP y sustancias corrosivas, explosivas o tóxicas.</p>`,
    practice: item => `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2><p class="lead">Estas actividades ofrecen retroalimentación y preparan para la evaluación.</p>${item.questions.map((q,i)=>questionHTML(q,i,'practice')).join('')}`,
    quiz: item => `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2><p class="lead">Responde las diez preguntas. Necesitas 80% para aprobar.</p>${course.quiz.map((q,i)=>questionHTML(q,i,'quiz')).join('')}<div style="margin-top:24px"><button class="button primary" id="submitQuiz">Calificar evaluación</button></div>`,
    result: item => resultHTML(item)
  };

  function questionHTML(q, index, mode) {
    const stored = mode === 'quiz' ? state.answers[q.id] : state.practice[q.id];
    return `<fieldset class="question" data-mode="${mode}" data-id="${q.id}" data-index="${index}"><legend>${index+1}. ${escapeHTML(q.prompt)}</legend><div class="options">${q.options.map((option,i)=>`<label class="option ${stored===i?'selected':''}"><input type="radio" name="${mode}-${q.id}" value="${i}" ${stored===i?'checked':''}> <span>${escapeHTML(option)}</span></label>`).join('')}</div><div class="feedback" id="feedback-${q.id}"></div></fieldset>`;
  }

  function resultHTML(item) {
    if (!state.submitted) return `<span class="eyebrow">${item.eyebrow}</span><h2>${item.title}</h2><p class="lead">Completa y califica la evaluación para consultar tu resultado.</p>`;
    const passed = state.score >= course.passingScore;
    return `<div class="result"><span class="eyebrow">${item.eyebrow}</span><h2>${passed?'¡Curso aprobado!':'Continúa practicando'}</h2><div class="score-ring" style="--score:${state.score}%"><strong>${state.score}%</strong></div><p class="lead" style="margin-inline:auto">${passed?'Has demostrado que reconoces los principales códigos de señalización y tuberías.':'Revisa el contenido y vuelve a intentar la evaluación. La calificación mínima es 80%.'}</p><div class="result-actions"><button class="button secondary" id="reviewCourse">Repasar contenido</button><button class="button primary" id="retryQuiz">Reintentar evaluación</button></div></div>`;
  }

  function bindScreen() {
    screen.querySelectorAll('input[type=radio]').forEach(input => input.addEventListener('change', event => {
      const field = event.target.closest('fieldset');
      const id = field.dataset.id;
      const value = Number(event.target.value);
      field.querySelectorAll('.option').forEach(x=>x.classList.remove('selected'));
      event.target.closest('.option').classList.add('selected');
      if (field.dataset.mode === 'quiz') state.answers[id] = value;
      else {
        state.practice[id] = value;
        const screenItem = course.screens[state.current];
        const q = screenItem.questions[Number(field.dataset.index)];
        const correct = value === q.answer;
        const feedback = field.querySelector('.feedback');
        feedback.textContent = `${correct?'Correcto.':'Revisa tu respuesta.'} ${q.feedback}`;
        feedback.className = `feedback show ${correct?'correct':'incorrect'}`;
      }
      save();
    }));
    $('#submitQuiz')?.addEventListener('click', submitQuiz);
    $('#reviewCourse')?.addEventListener('click', () => go(2));
    $('#retryQuiz')?.addEventListener('click', () => { state.answers={}; state.submitted=false; state.score=0; go(course.screens.findIndex(x=>x.type==='quiz')); });
  }

  function submitQuiz() {
    if (Object.keys(state.answers).length < course.quiz.length) return toast('Responde todas las preguntas antes de calificar.');
    let correct = 0;
    course.quiz.forEach((q,index) => {
      const ok = state.answers[q.id] === q.answer;
      if (ok) correct++;
      SCORM.recordInteraction(index,q,state.answers[q.id],ok);
    });
    state.score = Math.round(correct/course.quiz.length*100);
    state.submitted = true;
    SCORM.set('cmi.core.score.min',0);
    SCORM.set('cmi.core.score.max',100);
    SCORM.set('cmi.core.score.raw',state.score);
    SCORM.set('cmi.core.lesson_status',state.score>=course.passingScore?'passed':'failed');
    go(course.screens.findIndex(x=>x.type==='result'));
  }

  function go(index) {
    state.current = Math.max(0,Math.min(index,course.screens.length-1));
    if (!state.visited.includes(state.current)) state.visited.push(state.current);
    render();
    save();
    $('#main').focus();
    $('#sidebar').classList.remove('open');
  }

  function render() {
    const item = course.screens[state.current];
    screen.innerHTML = templates[item.type](item);
    bindScreen();
    prev.disabled = state.current === 0;
    next.disabled = state.current === course.screens.length-1 || (item.type==='quiz' && !state.submitted);
    next.textContent = state.current === course.screens.length-2 ? 'Ver resultado →' : 'Siguiente →';
    $('#counter').textContent = `${state.current+1} de ${course.screens.length}`;
    menu.querySelectorAll('.menu-item').forEach((button,index)=>{
      button.classList.toggle('active',index===state.current);
      button.classList.toggle('visited',state.visited.includes(index));
    });
    progress();
    window.scrollTo(0,0);
  }

  function toast(message) {
    const node = $('#toast'); node.textContent=message; node.classList.add('show');
    clearTimeout(toast.timer); toast.timer=setTimeout(()=>node.classList.remove('show'),2800);
  }

  prev.addEventListener('click',()=>go(state.current-1));
  next.addEventListener('click',()=>go(state.current+1));
  $('#menuButton').addEventListener('click',()=>$('#sidebar').classList.toggle('open'));
  window.addEventListener('beforeunload',()=>{ save(); SCORM.finish(); });
  restore(); buildMenu(); go(state.current);
  if (SCORM.isOffline()) toast('Modo de vista previa: el avance se guardará en este navegador.');
});
