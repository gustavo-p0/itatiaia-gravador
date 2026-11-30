export const advertisers = [
  { name: "Thermas Internacional", logo: "logo-thermas.png", copy: "Planeje seu day use", href: "https://thermasmg.com.br/comprar-dayuse/", theme: "thermas" },
  { name: "Postos Beija-Flor", logo: "logo-grupo-beija-flor.png", copy: "Encontre um posto", href: "https://grupobeijaflor.com/", theme: "beija-flor" },
  { name: "Xodó de Minas", logo: "logo-xodo.png", copy: "Pão de queijo, uai!", href: "https://www.xododeminas.com.br/", theme: "xodo" },
  { name: "Dedé Autopeças", logo: "logo-dede.png", copy: "Encontre sua peça", href: "https://dedepecas.com.br/", theme: "dede" },
  { name: "Ramah Implementos", logo: "logo-ramah.png", copy: "Conheça os implementos rodoviários", href: "https://www.ramahtecnologia.com.br/pt", theme: "ramah" },
];

/** @param {() => void} advance */
export function rotateAds(advance) {
  const rotation = setInterval(advance, 15_000);
  return () => clearInterval(rotation);
}
