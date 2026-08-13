fetch('data/content.json')
  .then(response => {
    if (!response.ok) throw new Error(`No se pudo cargar el contenido (${response.status})`);
    return response.json();
  })
  .then(course => {
    window.COURSE = course;
    window.dispatchEvent(new Event('course-ready'));
  })
  .catch(error => {
    document.getElementById('screen').innerHTML = `<h1>No se pudo iniciar el curso</h1><p>${error.message}</p>`;
  });
