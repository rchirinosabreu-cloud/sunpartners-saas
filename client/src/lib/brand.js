// Colores de la marca para lo que no pasa por las clases de estilo (PDF, confeti).
// Deben coincidir con los tokens de client/src/index.css.
export const BRAND = {
  primary: '#003C56',
  deep: '#122F3F',
  accent: '#F26B3A',
  cream: '#F4E7D3',
  sand: '#C8A57F',
  text: '#18242B',
  muted: '#6B7479',
  line: '#E6E1D8',
  soft: '#F8F6F2',
};

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export const AVATAR_COLORS = [BRAND.primary, BRAND.accent, BRAND.deep, BRAND.cream, BRAND.sand];
export const AVATAR_COLORS_ALT = [BRAND.accent, BRAND.primary, BRAND.cream, BRAND.sand, BRAND.deep];
