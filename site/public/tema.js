// Aplica o tema escolhido antes de pintar a página.
try {
  var tema = localStorage.getItem('tema');
  if (tema === 'claro' || tema === 'escuro') document.documentElement.dataset.tema = tema;
} catch (e) {}
