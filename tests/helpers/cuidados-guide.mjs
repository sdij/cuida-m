const formatAmount = (value) => value.toLocaleString("es-ES", {
  minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
  maximumFractionDigits: 2,
});

const table = (grades) => `<table><thead><tr><th>Grado</th><th>Máxima</th><th>Mínima</th></tr></thead><tbody>${
  Object.entries(grades).map(([grade, value]) => (
    `<tr><td>${grade}</td><td>${formatAmount(value.max)} €</td><td>${formatAmount(value.min)} €</td></tr>`
  )).join("")
}</tbody></table>`;

export function cuidadosGuideHtml(amounts, { version = "v1", noise = "" } = {}) {
  return `<!doctype html><html lang="es"><head><meta property="article:modified_time" content="2026-11-03T00:00:00Z"></head><body>
<p>${version} ${noise}</p>
<h2>Cuantías de la PEVS: Para los servicios de prevención</h2>${table(amounts.pevsSad)}
<h2>Cuantías de la PEVS para Atención Residencial:</h2>${table(amounts.pevsResidencia)}
<h2>Cuantías de la PEVS para Centro de Día:</h2>${table(amounts.pevsCentroDia)}
<h2>Cuantías de la PECEF</h2>${table(amounts.pecef)}
<h2>Cuantías de la PEAP</h2>${table(amounts.peap)}
</body></html>`;
}
